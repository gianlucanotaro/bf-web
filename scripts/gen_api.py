"""Generate the web API from the server KDL and the public request-table projection."""

import argparse
import json
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / 'work/server-src/bf-private-server'
ASSETS = SERVER / 'server/packet-generator/assets'
MANIFEST = Path(__file__).with_name('api_manifest.json')
EXTRA = Path(__file__).with_name('net_extra')  # shapes the server's KDL lacks, written here with their evidence
OUTPUT = ROOT / 'webapp/src/api/generated.ts'

TOKEN = re.compile(
    r'//[^\n]*|/\*|"""[\s\S]*?"""|\#+"{1,3}[\s\S]*?"{1,3}\#+'
    r'|"(?:\\[\s\S]|[^"\\])*"|\\[^\S\n]*\n|[^\S\n]+|[{};=\n]'
    r'|[^\s{};="]+'
)
IDENTIFIER = re.compile(r'[A-Za-z_$][\w$]*\Z', re.ASCII)
NUMBER = re.compile(r'(?:[iu](?:8|16|32|64)|f(?:32|64))(?:::(?:int|str))?\Z')
ARRAY = re.compile(r'\[(.+)\](?:::size\((\d+)\))?(?:::sep\((comma|colon|at)\))?\Z')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def dump(value):
    return json.dumps(value, ensure_ascii=True, separators=(', ', ': '))


def public_requests():
    """Discard each private tail at the input boundary, before decoding text."""
    with (SERVER / 're/notes/req_table.tsv').open('rb') as source:
        for number, line in enumerate(source, 1):
            columns = line.rstrip(b'\r\n').split(b'\t', 3)[:3]
            require(len(columns) == 3, f'Invalid public columns on request table line {number}')
            try:
                name, route, group = (column.decode('ascii') for column in columns)
            except UnicodeError:
                raise ValueError(f'Invalid public columns on request table line {number}') from None
            require(IDENTIFIER.fullmatch(name)
                    and re.fullmatch(r'/actionSymbol/[A-Za-z0-9]+\.php|/bf/gme/action\.php|\(inherit\)|EMPTY_URL|', route),
                    f'Invalid public columns on request table line {number}')
            yield name, route, group


def tokens(source):
    position = 0
    while position < len(source):
        if source.startswith('/*', position):
            depth = 1
            position += 2
            while depth:
                marker = re.search(r'/\*|\*/', source[position:])
                require(marker, 'Unterminated KDL comment')
                depth += 1 if marker[0] == '/*' else -1
                position += marker.end()
            continue
        match = TOKEN.match(source, position)
        require(match, 'Invalid KDL token')
        token = match[0]
        position = match.end()
        if token == '\n' or not (token.isspace() or token.startswith(('//', '\\'))):
            yield token


def parse(source):
    """Read KDL node heads and child blocks while preserving quoted tokens."""
    stream = iter(tokens(source))

    def block(nested):
        nodes = []
        head = []
        for token in stream:
            if token == '{':
                require(head, 'KDL block has no node')
                children = block(True)
                if head[0] != '/-':
                    nodes.append((head, children))
                head = []
            elif token in ('\n', ';', '}'):
                if head and head[0] != '/-':
                    nodes.append((head, []))
                head = []
                if token == '}':
                    require(nested, 'Unexpected KDL closing brace')
                    return nodes
            else:
                head.append(token)
        require(not nested, 'Unclosed KDL block')
        if head and head[0] != '/-':
            nodes.append((head, []))
        return nodes

    return block(False)


def string(token):
    return json.loads(token) if token.startswith('"') else token


def definitions():
    registry = defaultdict(list)
    extensions = defaultdict(list)  # `extend Name { field ... }` (net_extra only): fields the server KDL leaves out of a message
    parsed = {}

    def load(path):
        require((path.is_relative_to(ASSETS) or path.is_relative_to(EXTRA)) and path.is_file(), 'Invalid KDL import')
        if path in parsed:
            return
        try:
            parsed[path] = parse(path.read_text(encoding='utf-8'))
        except ValueError:
            raise ValueError(f'Cannot parse KDL file {path.relative_to(ASSETS)}') from None
        for head, children in parsed[path]:
            kind = head[0]
            if kind == 'import':
                require(len(head) == 2 and not children, 'Unsupported KDL import')
                load((path.parent / string(head[1])).resolve())
            elif kind == 'extend' and len(head) == 2 and path.is_relative_to(EXTRA):
                extensions[string(head[1])].extend(child for child in children if child[0][0] == 'field')
            elif kind in ('json', 'int-enum', 'str-enum') and len(head) >= 2:
                registry[string(head[1])].append((head, children))

    for path in sorted(ASSETS.rglob('*.kdl')) + sorted(EXTRA.glob('*.kdl')):
        load(path)
    for name, fields in extensions.items():
        require(len(registry[name]) == 1 and registry[name][0][0][0] == 'json', f'{name}: extend needs one json definition')
        head, children = registry[name][0]
        registry[name] = [(head, [*children, *fields])]
    return registry


def child_value(children, name, context, default=None):
    entries = [(head, nested) for head, nested in children if head[0] == name]
    if not entries and default is not None:
        return default
    require(len(entries) == 1, f'{context}: expected one {name}')
    head, nested = entries[0]
    require(len(head) == 2 and not nested, f'{context}: invalid {name}')
    return string(head[1])


def compile_schemas(registry, manifest):
    schemas = {}
    enums = {}
    used_overrides = set()
    used_refinements = set()
    used_literals = set()
    refinements = manifest['wireRefinements']
    extra_literals = manifest['observedEnumValues']
    exclusive = {}
    overrides = manifest['presence']

    def compile_type(raw, context):
        array = ARRAY.fullmatch(raw)
        if array:
            element, size, separator = array.groups()
            element_type, spec = compile_type(element, context)
            count = int(size) if size else None
            require(count is None or 0 < count <= 64, f'{context}: unsupported array size')
            require(not separator or spec[0] in ('scalar', 'enum', 'literal'),
                    f'{context}: unsupported separated element')
            ts = ('readonly [' + ', '.join([element_type] * count) + ']'
                  if count else f'readonly ({element_type})[]')
            return ts, ['array', spec, count, {'comma': ',', 'colon': ':', 'at': '@'}.get(separator)]
        if NUMBER.fullmatch(raw):
            base = raw.split('::')[0]
            return ('string' if base in ('i64', 'u64') else 'number'), ['scalar', raw]
        if raw in ('datetime', 'datetime-unix', 'datetime-unix::str'):
            return 'string', ['scalar', raw]
        if raw in ('str', 'bool', 'bool::bool', 'bool::str', 'bool::int'):
            return ('string' if raw == 'str' else 'boolean'), ['scalar', raw]
        if raw in ('#true', '#false') or re.fullmatch(r'-?\d+', raw):
            value = {'#true': True, '#false': False}.get(raw)
            if value is None:
                value = int(raw)
            require(abs(value) <= 2**53 - 1, f'{context}: unsafe numeric literal')
            return dump(value), ['literal', value]
        require(IDENTIFIER.fullmatch(raw), f'{context}: unsupported type')
        visit(raw)
        return raw, (['enum', enums[raw]] if raw in enums else ['row', raw])

    def visit(name):
        if name in schemas or name in enums:
            return
        if name == 'EmptyAck':
            schemas[name] = {}
            return
        definitions_for_name = registry[name]
        require(len(definitions_for_name) == 1, f'{name}: missing or ambiguous KDL definition')
        head, children = definitions_for_name[0]
        kind = head[0]
        if kind != 'json':
            require(kind == 'str-enum' or (len(head) == 5 and head[2:4] == ['start', '=']),
                    f'{name}: unsupported enum header')
            values = []
            for variant, nodes in children:
                if variant[0] == 'doc':
                    continue
                require(variant[0] == 'variant' and len(variant) == 2,
                        f'{name}: unsupported enum variant')
                values.append(child_value(nodes, 'value', name) if kind == 'str-enum'
                              else int(child_value(nodes, 'value', name, str(values[-1] + 1 if values else int(head[4])))))
            if name in extra_literals:
                used_literals.add(name)
                require(kind == 'str-enum', f'{name}: observed values require a string enum')
                values.extend(extra_literals[name]['values'])
            require(values and len(set(values)) == len(values), f'{name}: invalid enum values')
            enums[name] = values
            return
        require(len(head) == 2, f'{name}: unsupported JSON header')
        fields = schemas[name] = {}
        variant = refinements.get(name)
        if variant:
            used_refinements.add(name)
            require('evidence' in variant, f'{name}: missing variant evidence')
            require([(field, child_value(nodes, 'key', name)) for field, nodes in children
                     if field[0] == 'field'] == [(['field', 'mock', 'type', '=', '"str"'], 'INVALID')],
                    f'{name}: expected the KDL placeholder')
            alternatives = variant['oneOf']
            require(len(alternatives) > 1 and len(set(alternatives.values())) == len(alternatives),
                    f'{name}: invalid variants')
            exclusive[name] = list(alternatives)
            for field, key in alternatives.items():
                fields[field] = ('number', key, ['scalar', 'i32::str'], True)
            for field, (key, raw) in variant['common'].items():
                require(field not in fields and key not in {value[1] for value in fields.values()},
                        f'{name}.{field}: duplicate variant field')
                ts, spec = compile_type(raw, f'{name}.{field}')
                fields[field] = (ts, key, spec, True)
            return
        keys = set()
        override = overrides.get(name, {})
        for field, nodes in children:
            if field[0] in ('doc', 'hash'):
                continue
            require(len(field) == 5 and field[0] == 'field' and field[2:4] == ['type', '='],
                    f'{name}: unsupported field declaration')
            field_name = string(field[1])
            context = f'{name}.{field_name}'
            require(field_name not in fields, f'{context}: duplicate field')
            key = child_value(nodes, 'key', context)
            require(key not in keys, f'{context}: duplicate wire key')
            keys.add(key)
            require(all(child[0] in ('doc', 'key', 'optional') for child, _ in nodes),
                    f'{context}: unsupported field modifier')
            optional = child_value(nodes, 'optional', context, '#false')
            require(optional in ('#true', '#false'), f'{context}: invalid optional flag')
            ts, spec = compile_type(string(field[4]), context)
            if context in refinements:
                used_refinements.add(context)
                refinement = refinements[context]
                require('evidence' in refinement, f'{context}: missing refinement evidence')
                if 'acceptEmpty' in refinement:
                    require(spec[0] == 'enum' and '' not in spec[1], f'{context}: invalid empty enum variant')
                    ts += ' | ""'
                    spec = ['enum', [*spec[1], '']]
                else:
                    ts, spec = compile_type(refinement['type'], context)
            if field_name in override:
                used_overrides.add((name, field_name))
                optional = override[field_name]
            elif 'default' in override:
                used_overrides.add((name, 'default'))
                optional = override['default']
            else:
                optional = optional == '#true'
            require(type(optional) is bool, f'{context}: invalid presence override')
            fields[field_name] = (ts, key, spec, optional)

    for entry in manifest['classes'].values():
        if 'reason' not in entry:
            visit(entry['request'])
            visit(entry['response'])
    require(used_overrides == {(name, field) for name, fields in overrides.items() for field in fields},
            'Unused manifest presence override')
    require(used_refinements == set(refinements) and used_literals == set(extra_literals),
            'Unused manifest wire refinement')
    return schemas, enums, exclusive


def generate(manifest):
    requests = sorted(public_requests())
    classes = manifest['classes']
    require(len(requests) == len({name for name, _, _ in requests}), 'Duplicate request class')
    require(set(classes) == {name for name, _, _ in requests}, 'Manifest does not cover the request table')
    methods = set()
    for name, _, _ in requests:
        entry = classes[name]
        require(IDENTIFIER.fullmatch(entry['method']) and entry['method'] not in methods,
                f'{name}: invalid or duplicate method name')
        methods.add(entry['method'])
        require((set(entry) == {'method', 'reason'} and entry['reason'])
                or set(entry) in ({'method', 'request', 'response'},
                                  {'method', 'request', 'response', 'evidence'}),
                f'{name}: invalid manifest entry')
    schemas, enums, exclusive = compile_schemas(definitions(), manifest)
    lines = [
        '// Generated by scripts/gen_api.py. Do not edit.',
        "import { makeCodecs, type Codec, type Schemas, type WireRow } from './codec.ts';",
        '',
    ]
    for name, values in sorted(enums.items()):
        lines.append(f'export type {name} = ' + ' | '.join(map(dump, values)) + ';')
    for name, fields in sorted(schemas.items()):
        if not fields:
            lines.append(f'export type {name} = Record<string, never>;')
            continue
        if name in exclusive:
            alternatives = exclusive[name]
            lines.append(f'export type {name} = {{')
            for field, (ts, _, _, _) in fields.items():
                if field not in alternatives:
                    lines.append(f'  {dump(field)}?: {ts};')
            lines.append('} & (')
            for chosen in alternatives:
                options = [f'{field}: number' if field == chosen else f'{field}?: never' for field in alternatives]
                lines.append('  | { ' + '; '.join(options) + ' }')
            lines.append(');')
            continue
        lines.append(f'export interface {name} {{')
        for field, (ts, _, _, optional) in fields.items():
            lines.append(f'  {dump(field)}{"?" if optional else ""}: {ts};')
        lines.append('}')
    lines += ['', 'interface SchemaTypes {']
    lines += [f'  {name}: {name};' for name in sorted(schemas)]
    lines += ['}', 'const schemas: Schemas = {']
    for name, fields in sorted(schemas.items()):
        lines.append(f'  {name}: {{ fields: [')
        for field, (_, key, spec, optional) in fields.items():
            lines.append(f'    {dump([field, key, spec, optional])},')
        constraint = f', oneOf: {dump(exclusive[name])}' if name in exclusive else ''
        lines.append(f'  ]{constraint} }},')
    lines += ['};', '',
              'export const codecs = makeCodecs(schemas) as { [K in keyof SchemaTypes]: Codec<SchemaTypes[K]> };',
              '', 'export interface RequestMap {']
    for name, _, _ in requests:
        entry = classes[name]
        lines.append(f'  {name}: {{ request: {entry.get("request", "never")}; '
                     f'response: {entry.get("response", "never")} }};')
    lines += ['}', 'export type RequestClass = keyof RequestMap;',
              'export type ApiReply = {',
              '  [K in RequestClass]: { requestClass: K; body: RequestMap[K]["response"] }',
              '}[RequestClass];',
              'export type OnReply = (reply: ApiReply) => void;',
              'export interface WireTransport {',
              '  call(requestClass: RequestClass, encoded: WireRow): Promise<WireRow>;',
              '}', '', 'export const requestMetadata = {']
    for name, route, group in requests:
        entry = classes[name]
        metadata = {'route': route, 'group': group, 'method': entry['method']}
        if 'reason' in entry:
            metadata['unavailableReason'] = entry['reason']
        lines.append(f'  {name}: {dump(metadata)},')
    lines += ['} as const satisfies Record<RequestClass, {',
              '  route: string; group: string; method: string; unavailableReason?: string;',
              '}>;', '', 'export interface Api {']
    for name, _, _ in requests:
        entry = classes[name]
        lines.append(f'  {entry["method"]}(input: {entry.get("request", "never")}): '
                     f'Promise<{entry.get("response", "never")}>;')
    lines += ['}', '', 'export function createApi(transport: WireTransport, onReply: OnReply): Api {',
              '  return {']
    for name, _, _ in requests:
        entry = classes[name]
        lines.append(f'    async {entry["method"]}({"_input" if "reason" in entry else "input"}) {{')
        if 'reason' in entry:
            lines.append(f'      throw new Error(requestMetadata.{name}.unavailableReason);')
        else:
            lines += [
                f'      const encoded = codecs.{entry["request"]}.encode(input);',
                f'      const wire = await transport.call({dump(name)}, encoded);',
                f'      const body = codecs.{entry["response"]}.decode(wire);',
                f'      onReply({{ requestClass: {dump(name)}, body }});',
                '      return body;',
            ]
        lines.append('    },')
    lines += ['  };', '}', '']
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='fail if generated.ts would change')
    args = parser.parse_args()
    try:
        output = generate(json.loads(MANIFEST.read_text(encoding='utf-8')))
        if args.check:
            require(OUTPUT.is_file() and OUTPUT.read_bytes() == output.encode('utf-8'),
                    'generated.ts is stale. Run python3 -I scripts/gen_api.py')
        else:
            OUTPUT.write_text(output, encoding='utf-8')
    except (OSError, ValueError) as error:
        parser.exit(1, f'gen_api: {error}\n')


if __name__ == '__main__':
    main()
