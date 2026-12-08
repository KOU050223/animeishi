import * as Location from "expo-location";
import type { ResolvePlaceName } from "./types";

export const resolvePlaceName: ResolvePlaceName = async () => {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== Location.PermissionStatus.GRANTED) {
      return { kind: "denied" };
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Low,
    });
    const places = await Location.reverseGeocodeAsync(position.coords);
    const place = places[0];
    if (!place) return { kind: "unavailable" };

    const name =
      place.name && place.name !== place.city
        ? place.name
        : [place.city, place.region, place.country]
            .filter((p): p is string => !!p)
            .join(" ") || null;
    return name ? { kind: "ok", name } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
};
