import { handleDemoTabKey } from "@/components/product/demo-tab-keyboard";

export function ShowcaseTabs<T extends string>({ id, label, className, tabs, value, onChange }: {
  id: string;
  label: string;
  className: string;
  tabs: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className={className} role="tablist" aria-label={label}>
      {tabs.map(([key, title], index) => (
        <button key={key} id={`${id}-${key}`} type="button" role="tab" aria-selected={value === key}
          aria-controls={`${id}-panel`} tabIndex={value === key ? 0 : -1}
          onClick={() => onChange(key)} onKeyDown={event => handleDemoTabKey(event, index, next => onChange(tabs[next][0]))}>
          {title}
        </button>
      ))}
    </div>
  );
}
