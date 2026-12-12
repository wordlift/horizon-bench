/**
 * VENDORED from the decision tool of a sales assistant in production (copied 12 Dec 2026), without the default
 * argument (the production policy text, which the benchmark never used): the policy
 * block and the line that tells the model to cite it, returned with an ask_first answer. The benchmark passes the
 * sandbox's own policy record.
 */
export function askFirstPolicy(policy) {
  return { policy: { id: policy.id, text: policy.text },
    cite: ` When you say why you ask, cite the policy: [${policy.id}] (${policy.text})` };
}
