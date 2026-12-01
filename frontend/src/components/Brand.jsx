import jeepneyMark from "../assets/jeepney-icon.svg";

export default function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <img src={jeepneyMark} width="36" height="36" alt="" />
      </span>
      <span>Boundary-Kita</span>
    </div>
  );
}
