import jeepneyIcon from "../assets/jeepney-icon.svg";

export default function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <img src={jeepneyIcon} width="32" height="28" alt="" />
      </span>
      <span>Boundary-Kita</span>
    </div>
  );
}
