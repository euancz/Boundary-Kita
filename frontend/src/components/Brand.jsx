import jeepneyIllustration from "../assets/mabalacat-jeepney-profile.webp";

export default function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <img src={jeepneyIllustration} width="66" height="22" alt="" />
      </span>
      <span>Boundary-Kita</span>
    </div>
  );
}
