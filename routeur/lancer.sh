#!/bin/sh
# Lance GraphHopper dans Docker sur les régions autour de Paris et la Corse (donnees/, ignoré par git).
# Premier lancement : fusion des régions OSM puis import (quelques minutes), ensuite démarrage direct.
set -eu
cd "$(dirname "$0")/.."
D="$PWD/donnees"
REGIONS="ile-de-france picardie haute-normandie centre champagne-ardenne bourgogne corse"
VERSION=11.1

mkdir -p "$D/osm"
for r in $REGIONS; do
  [ -s "$D/osm/$r.osm.pbf" ] || curl -L --fail --retry 5 -o "$D/osm/$r.osm.pbf" "https://download.geofabrik.de/europe/france/$r-latest.osm.pbf"
done
[ -s "$D/graphhopper-web-$VERSION.jar" ] || curl -L --fail -o "$D/graphhopper-web-$VERSION.jar" \
  "https://github.com/graphhopper/graphhopper/releases/download/$VERSION/graphhopper-web-$VERSION.jar"

# Liste des régions changée depuis la dernière fusion : on refait la fusion et l'import du graphe.
if [ "$(cat "$D/osm/zone.regions" 2>/dev/null)" != "$REGIONS" ]; then
  rm -rf "$D/osm/zone.osm.pbf" "$D/graphhopper-cache"
fi
if [ ! -s "$D/osm/zone.osm.pbf" ]; then
  fichiers=""
  for r in $REGIONS; do fichiers="$fichiers /donnees/osm/$r.osm.pbf"; done
  docker run --rm -v "$D:/donnees" debian:bookworm-slim sh -c \
    "apt-get update -qq && apt-get install -y -qq osmium-tool >/dev/null && osmium merge $fichiers -o /donnees/osm/zone.osm.pbf --overwrite"
  echo "$REGIONS" > "$D/osm/zone.regions"
fi

docker rm -f kilomania-routeur >/dev/null 2>&1 || true
docker run -d --name kilomania-routeur -p 8989:8989 -p 8990:8990 \
  -v "$D:/donnees" -v "$PWD/routeur/config.yml:/config.yml:ro" \
  -e JAVA_TOOL_OPTIONS="-Xmx6g" \
  eclipse-temurin:21-jre java -jar "/donnees/graphhopper-web-$VERSION.jar" server /config.yml
echo "Routeur lancé (docker logs -f kilomania-routeur) ; prêt quand http://localhost:8989/health répond OK."
