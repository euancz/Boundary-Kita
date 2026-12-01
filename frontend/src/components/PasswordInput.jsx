import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function PasswordInput(props) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return <div className="password-field">
    <input {...props} type={visible ? "text" : "password"} />
    <button type="button" className="password-toggle" aria-controls={props.id}
      aria-label={visible ? "Hide password" : "Show password"} disabled={props.disabled}
      onClick={() => setVisible(!visible)}>
      <Icon size={18} aria-hidden="true" />
    </button>
  </div>;
}
