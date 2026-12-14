import type { InputHTMLAttributes } from "react";
import { validTime24 } from "./visitDateTime";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  value: string;
  onValue: (value: string) => void;
};

export function Time24({ value, onValue, ...props }: Props) {
  return (
    <input
      type="text"
      inputMode="numeric"
      placeholder="HH:mm"
      autoComplete="off"
      aria-description="Hora de 00:00 a 23:59. Escribe cuatro dígitos."
      aria-invalid={value.length === 5 && !validTime24(value)}
      {...props}
      value={value}
      onChange={(event) => {
        const raw = event.target.value;
        if (/^\d{3,4}$/.test(raw)) {
          onValue(raw.slice(0, 2) + ":" + raw.slice(2));
        } else if (/^\d{0,2}(:\d{0,2})?$/.test(raw)) {
          onValue(raw);
        }
      }}
      onBlur={() => {
        if (/^\d:\d{2}$/.test(value)) onValue("0" + value);
      }}
    />
  );
}

export function DateTime24({ label, value, onValue }: {
  label: string;
  value: string;
  onValue: (value: string) => void;
}) {
  const [date, time = ""] = value.split("T");
  return (
    <div className="date-time-24">
      <label>
        {label}
        <input type="date" value={date} onChange={e => onValue(e.target.value + "T" + time)} />
      </label>
      <label>
        Hora (24 h)
        <Time24 value={time} onValue={next => onValue(date + "T" + next)} />
      </label>
    </div>
  );
}
