import { Input, type InputProps } from "./Input";

/** Phone number input. Users may type spaces or dashes; the form normalizes to E.164 before sending. */
export function PhoneInput({ className, ...rest }: Omit<InputProps, "type">) {
  return (
    <Input
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      placeholder="+992 90 123 45 67"
      className={className ? `tabular ${className}` : "tabular"}
      {...rest}
    />
  );
}
