import { useEffect } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";

export default function RouteFrame({ start, end, points, request, routeId }) {
  const map = useMap();
  const [startLat, startLng] = start || [];
  const [endLat, endLng] = end || [];

  useEffect(() => {
    if ([startLat, startLng, endLat, endLng].some(value => value == null)) return;
    const bounds = L.latLngBounds(points || []).extend([startLat, startLng]).extend([endLat, endLng]);
    function fit() {
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 16, animate: false });
    }
    fit();
    map.on("resize", fit);
    return () => { map.off("resize", fit); };
  }, [map, startLat, startLng, endLat, endLng, points, request, routeId]);

  return null;
}
