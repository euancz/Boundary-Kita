import { cloneElement, useId, useState } from "react";
import { ChevronDown } from "lucide-react";

export function Field({ label, children }) {
  const id = useId();
  const [missing, setMissing] = useState(false);
  const isSelect = children.type === "select";
  return (
    <div className="form-field" onInvalidCapture={event => setMissing(event.target.validity.valueMissing)}
      onInputCapture={event => { if (!event.target.validity?.valueMissing) setMissing(false); }}>
      <label htmlFor={id}>{label}{missing && !isSelect && children.props.required && <span className="required-marker" aria-hidden="true"> *</span>}</label>
      {isSelect ? (
        <div className="select-control">
          {cloneElement(children, { id })}
          <ChevronDown size={16} aria-hidden="true" />
        </div>
      ) : cloneElement(children, { id })}
    </div>
  );
}

export function JeepneySelect({ units, name = "jeepney", defaultValue = "", currentUnit, required = false }) {
  return (
    <Field label="Jeepney">
      <select name={name} defaultValue={defaultValue || ""} required={required}>
        <option value="">{required ? "Select a jeepney" : "Unassigned"}</option>
        {currentUnit?.id && !units.some((unit) => unit.id === currentUnit.id) && (
          <option value={currentUnit.id}>Unit {currentUnit.unit_no} (archived)</option>
        )}
        {units.map((unit) => <option value={unit.id} key={unit.id}>Unit {unit.unit_no} · {unit.plate_no}</option>)}
      </select>
    </Field>
  );
}

export function DriverSelect({ drivers }) {
  return (
    <Field label="Driver">
      <select name="driver" defaultValue="" required>
        <option value="">Select a driver</option>
        {drivers.map((driver) => <option value={driver.id} key={driver.id}>{driver.name} · {driver.license}</option>)}
      </select>
    </Field>
  );
}
