// Style de la carte (docs/DESIGN.md, « Carte ») : vectoriel sombre en vue large, puis fondu vers la
// photo aérienne de l'IGN en zoom serré, sous un voile sarcelle ; noms des lieux toujours au-dessus.
// Aucun import React Native : le style est testé par node --test (tests/carte.test.ts).
import type { ExpressionSpecification, LineLayerSpecification, StyleSpecification, SymbolLayerSpecification } from "@maplibre/maplibre-gl-style-spec";
import { C } from "./theme.ts";

/** Fondu vers la photo aérienne : invisible jusqu'à `debut`, opaque à partir de `fin` (échelle de la commune). */
export const ZOOM_PHOTO = { debut: 11.5, fin: 13 } as const;
/** Voile sarcelle posé sur la photo, une fois le fondu fini. */
export const VOILE_PHOTO = 0.28;

/** Opacité de la photo aérienne à un niveau de zoom (même courbe que le style, pour les tests). */
export function opacitePhoto(zoom: number): number {
  if (zoom <= ZOOM_PHOTO.debut) return 0;
  if (zoom >= ZOOM_PHOTO.fin) return 1;
  return (zoom - ZOOM_PHOTO.debut) / (ZOOM_PHOTO.fin - ZOOM_PHOTO.debut);
}

const fondu = (max: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], ZOOM_PHOTO.debut, 0, ZOOM_PHOTO.fin, max];

// Couleurs propres à la carte, dérivées de la palette : terres = nuit, eau plus foncée, routes discrètes.
const CARTE = {
  eau: "#071A1F",
  vegetation: "#11323A",
  habitat: "#133640",
  routeMajeure: "#3A6C75",
  routeMoyenne: "#2C5A63",
  routeMineure: "#21494F",
  frontiere: "#4E7F87",
} as const;

const route = (id: string, classes: string[], couleur: string, largeur: [number, number, number, number], minzoom = 0): LineLayerSpecification => ({
  id,
  type: "line",
  source: "carte",
  "source-layer": "transportation",
  minzoom,
  filter: ["match", ["get", "class"], classes, true, false],
  layout: { "line-cap": "round", "line-join": "round" },
  paint: { "line-color": couleur, "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], ...largeur] },
});

const nom: ExpressionSpecification = ["coalesce", ["get", "name:fr"], ["get", "name"]];
const lieu = (id: string, classe: string, minzoom: number, taille: [number, number, number, number], couleur: string): SymbolLayerSpecification => ({
  id,
  type: "symbol",
  source: "carte",
  "source-layer": "place",
  minzoom,
  filter: ["==", ["get", "class"], classe],
  layout: { "text-field": nom, "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], ...taille], "text-max-width": 8 },
  // Halo sombre : les noms restent lisibles sur la photo comme sur le vectoriel.
  paint: { "text-color": couleur, "text-halo-color": C.nuit, "text-halo-width": 1.6 },
});

/** Style MapLibre complet de la carte. */
export function styleCarte(): StyleSpecification {
  return {
    version: 8,
    name: "Kilomania",
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      carte: { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: "© OpenStreetMap, OpenMapTiles, OpenFreeMap" },
      photo: {
        type: "raster",
        tiles: [
          "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg",
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: "© IGN, BD ORTHO (Etalab)",
      },
    },
    layers: [
      { id: "terres", type: "background", paint: { "background-color": C.nuit } },
      { id: "habitat", type: "fill", source: "carte", "source-layer": "landuse", filter: ["match", ["get", "class"], ["residential", "suburb", "neighbourhood"], true, false], paint: { "fill-color": CARTE.habitat } },
      { id: "vegetation", type: "fill", source: "carte", "source-layer": "landcover", filter: ["match", ["get", "class"], ["wood", "forest", "grass"], true, false], paint: { "fill-color": CARTE.vegetation, "fill-opacity": 0.7 } },
      { id: "eau", type: "fill", source: "carte", "source-layer": "water", filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "fill-color": CARTE.eau } },
      { id: "cours-eau", type: "line", source: "carte", "source-layer": "waterway", minzoom: 8, paint: { "line-color": CARTE.eau, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.5, 14, 2] } },
      { id: "frontieres", type: "line", source: "carte", "source-layer": "boundary", filter: ["==", ["get", "admin_level"], 2], paint: { "line-color": CARTE.frontiere, "line-width": 1, "line-dasharray": [3, 2] } },
      route("routes-mineures", ["minor", "service"], CARTE.routeMineure, [12, 0.5, 16, 4], 12),
      route("routes-moyennes", ["secondary", "tertiary"], CARTE.routeMoyenne, [8, 0.4, 16, 6], 8),
      route("routes-majeures", ["motorway", "trunk", "primary"], CARTE.routeMajeure, [5, 0.4, 16, 8], 5),
      // Photo aérienne : chargée seulement près du seuil, pour ne pas télécharger de tuiles invisibles.
      { id: "photo", type: "raster", source: "photo", minzoom: ZOOM_PHOTO.debut - 0.5, paint: { "raster-opacity": fondu(1), "raster-fade-duration": 200 } },
      // Voile sarcelle sur la photo : la trace et le coureur turquoise restent ce qu'on voit d'abord.
      { id: "voile", type: "background", minzoom: ZOOM_PHOTO.debut, paint: { "background-color": C.nuit, "background-opacity": fondu(VOILE_PHOTO) } },
      lieu("villages", "village", 10, [10, 11, 14, 14], C.texte2),
      lieu("bourgs", "town", 7, [7, 11, 13, 16], C.texte),
      lieu("villes", "city", 4, [4, 12, 12, 20], C.texte),
    ],
  };
}
