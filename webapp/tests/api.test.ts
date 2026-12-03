import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  codecs, createApi, requestMetadata,
  type ApiReply, type CreateUserReq, type InitializeReq, type MissionEndReq,
} from '../src/api/generated.ts';

const login = { gumi_live_userid: '9007199254740993', target_os: '2', tutorial_end_flag: false } as const;
const initialize = { loginInfo: [login] } satisfies InitializeReq;
const create = {
  loginInfo: [{ ...login, handle_name: 'Player' }],
  selectedElement: [{ element: 1 }],
} satisfies CreateUserReq;
const end = {
  loginInfo: [login],
  mission_num: [{ serial_id: 1000000001, drop_info: '', mission_status: 2 }],
  battle_result: [{
    use_item_log: '', zel: 10, karma: 0, clear_turns: '1',
    item_rewards: '', unit_rewards: '', battle_crystal_num: 0, heart_crystal_num: 0,
    max_turn_damage: 12, max_turn_spark_cnt: 0, spark_cnt: 0, skill_use_cnt: 0,
    mimic_cnt: 0, one_attack_damage: 12,
  }],
  party_deck_info: [{ user_unit_id: '9223372036854775807', deck_type: 1, deck_num: 0, member_type: 1, disp_order: 0 }],
} satisfies MissionEndReq;

test('Initialize, CreateUser and MissionEnd request codecs round-trip known wire rows', () => {
  const wireLogin = { iN7buP2h: '9007199254740993', DFY3k6qp: '2', sv6BEI8X: '0' };
  const initWire = codecs.InitializeReq.encode(initialize);
  assert.deepEqual(initWire, { IKqx1Cn9: [wireLogin] });
  assert.deepEqual(codecs.InitializeReq.decode(initWire), initialize);

  const createWire = codecs.CreateUserReq.encode(create);
  assert.deepEqual(createWire, {
    IKqx1Cn9: [{ ...wireLogin, B5JQyV8j: 'Player' }],
    '9u45RGcV': [{ Kn51uR4Y: '1' }],
  });
  assert.deepEqual(codecs.CreateUserReq.decode(createWire), create);

  const endWire = codecs.MissionEndReq.encode(end);
  assert.deepEqual(endWire, {
    IKqx1Cn9: [wireLogin],
    Kz7qfSs5: [{ k9cxD7Ba: '1000000001', LE6JkUp7: '', j3g5P4cq: '2' }],
    rXvA1E5y: [{
      '47cJBUxz': '', Najhr8m6: '10', HTVh8a65: '0', Lu0pAk1R: '1', '4T0Q2Bh5': '', '3MAT6quo': '',
      hoG2ieT5: '0', '6PLsn8xo': '0', '5NRJQ1LU': '12', XP06YWdT: '0', U8uZLA34: '0',
      rZQJF5G9: '0', TW1Mrtp5: '0', e6BKoYy9: '12',
    }],
    '0xgIw1Ns': [{ edy7fq3L: '9223372036854775807', U9ABSYEp: '1', zsiAn9P1: '0', gr48vsdJ: '1', XuJL4pc5: '0' }],
  });
  assert.deepEqual(codecs.MissionEndReq.decode(endWire), end);
});

// Independently specified synthetic reply fixtures, using protocol field symbols.
const missionReply = {
  F5Vs19mb: [{
    '92ms7J5M': '', wPb5uMR9: '0', '81CsGAR9': '1', d96tuT2E: '5', '0egM9p7I': '0',
    '4sQ8vBXm': '1', NgPQbA46: '1', mauD5qZ1: '1', '3MAT6quo': '', Najhr8m6: '10',
    HTVh8a65: '0', b8D18b7e: '0', '7adBa819': '0', gzs3Bw10: '0', '03fFk30f': '0', S2ChOKo6: '',
  }],
  UT1SVg59: [{ j28VNcUW: '1', HIQoGb10: '0' }],
  yXNM8kL3: [{ MHx05sXt: '1', C1vG0iKh: '0' }, { j28VNcUW: '1' }],
  '9wjrh74P': [],
  unknown_section: ['ignored'],
};

const gachaReply = {
  Km35HAXv: [
    { edy7fq3L: '101', g30VnzQh: '', u0vkt9yH: '0' },
    { edy7fq3L: '102', g30VnzQh: 'special', u0vkt9yH: '2' },
  ],
  GV81ctzR: [],
};

test('MissionEnd and GachaAction decode delta and result fixtures', () => {
  const mission = codecs.MissionEndResp.decode(missionReply);
  assert.equal(mission.reward_info[0].clear_mission_id, 1);
  assert.equal(mission.reward_info[0].zel, 10);
  assert.equal(mission.reward_info[0].karma, 0);
  assert.equal(mission.reward_info[0].reward_units, '');
  assert.deepEqual(mission.clear_mission_info, [{ mission_id: 1, clear_cnt: 0 }]);
  assert.deepEqual(mission.permitPlace, [{ dungeon_id: 1, enterable: false }, { mission_id: 1 }]);
  assert.deepEqual(mission.warehouse_info, []);
  assert.equal(Object.hasOwn(mission, 'unit_info'), false);
  assert.equal(Object.hasOwn(mission, 'unknown_section'), false);

  assert.deepEqual(codecs.GachaActionResp.decode(gachaReply), {
    ope_user_unit: [
      { user_unit_id: 101, change_rate_info: '', gacha_effect_id: 0 },
      { user_unit_id: 102, change_rate_info: 'special', gacha_effect_id: 2 },
    ],
    unit_dictionary: [],
  });
});

test('separator arrays use declared scalar conversion and preserve empty lists', () => {
  const wire = { XIvaD6Jp: '1', '7Ffmi96v': '2', s35idar9: '', TAFzS4j3: '', r7MSYD2c: '10,0,23' };
  const selector = codecs.UnitSelectorGachaMst.decode(wire);
  assert.deepEqual(selector.unit_pool, [10, 0, 23]);
  assert.deepEqual(codecs.UnitSelectorGachaMst.encode(selector), wire);
  assert.deepEqual(codecs.UnitSelectorGachaMst.decode({ ...wire, r7MSYD2c: '' }).unit_pool, []);
  assert.throws(() => codecs.UnitSelectorGachaMst.decode({ ...wire, r7MSYD2c: '10,,23' }), /unit_pool\[1\]/);
});

test('required fields, array shapes, literals and numeric boundaries are checked', () => {
  assert.throws(() => codecs.InitializeReq.decode({}), /loginInfo.*required/);
  assert.throws(() => codecs.InitializeReq.decode({ IKqx1Cn9: [] }), /length 1/);
  assert.throws(() => codecs.InitializeReq.decode({ IKqx1Cn9: [{ DFY3k6qp: '99', iN7buP2h: '1' }] }), /target_os/);
  assert.throws(() => codecs.MissionEndResp.decode({ ...missionReply, F5Vs19mb: [{}] }), /reward_info\[0\].clear_bonus/);
  assert.throws(() => codecs.GachaActionResp.decode({ Km35HAXv: [null] }), /ope_user_unit\[0\].*object/);
  assert.throws(() => codecs.PermitPlace.decode({ MHx05sXt: '1', j28VNcUW: '1' }), /exactly one entity id/);
  for (const serial of ['', '1.25', ' 1', '0x10', -1, 4294967296, Infinity]) {
    assert.throws(() => codecs.MissionNumInfo.decode({ k9cxD7Ba: serial, LE6JkUp7: '' }), /serial_id/);
  }
  assert.throws(() => codecs.UserPartyDeckInfo.decode({
    edy7fq3L: 9007199254740992, U9ABSYEp: '1', zsiAn9P1: '0', gr48vsdJ: '1', XuJL4pc5: '0',
  }), /exact 64-bit integer/);
  assert.throws(() => codecs.UserPartyDeckInfo.encode({
    ...end.party_deck_info[0], user_unit_id: '9223372036854775808',
  }), /i64/);
});

test('named wrappers use class identity and notify only after successful decode', async () => {
  const replies: ApiReply[] = [];
  const calls: string[] = [];
  const api = createApi({
    async call(requestClass, wire) {
      calls.push(requestClass);
      if (requestClass === 'CreateUserRequest') {
        assert.deepEqual(wire['9u45RGcV'], [{ Kn51uR4Y: '1' }]);
        return {};
      }
      if (requestClass === 'MissionEndRequest') return missionReply;
      if (requestClass === 'InitializeRequest') return {};
      throw new Error('transport rejected');
    },
  }, reply => replies.push(reply));
  const ack = await api.createUser(create);
  assert.deepEqual(replies, [{ requestClass: 'CreateUserRequest', body: ack }]);
  const mission = await api.missionEnd(end);
  assert.equal(replies[1]?.body, mission);
  await assert.rejects(api.initialize(initialize), /required field/);
  await assert.rejects(api.getUserInfo({ loginInfo: [login] }), /transport rejected/);
  await assert.rejects(api.initialize2(undefined as never), /separate class contract is unverified/);
  assert.equal(replies.length, 2);
  assert.deepEqual(calls, ['CreateUserRequest', 'MissionEndRequest', 'InitializeRequest', 'GetUserInfoRequest']);
  assert.equal(requestMetadata.InitializeRequest.group, requestMetadata.InitializeRequest2.group);
  assert.equal(requestMetadata.InitializeRequest2.route, '(inherit)');
});
