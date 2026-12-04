export function Brand({ subtitle = "COMMERCIAL ACCOUNTING" }: { subtitle?: string }) {
  return <span className="trial-brand" dir="ltr"><span className="v2-brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
    <span>Money Coder<sup>®</sup><small>{subtitle}</small></span></span>;
}
