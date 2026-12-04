// Share an identical submission while it is pending. A different submission
// must wait for the caller to observe the first result and refresh its selection.
export function singleFlight<Input, Result>(submit: (input: Input) => Promise<Result>) {
  let pending: { key: string; result: Promise<Result> } | undefined;
  return (input: Input): Promise<Result> => {
    const key = JSON.stringify(input);
    if (pending) {
      return pending.key === key ? pending.result : Promise.reject(new Error('A mutation is already pending'));
    }
    const result = Promise.resolve(submit(input)).finally(() => { pending = undefined; });
    pending = { key, result };
    return result;
  };
}
