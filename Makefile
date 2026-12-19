# Pipeline de datos reproducible. Requiere: python3 (scripts/requirements.txt), osmium-tool.
RAW=data/raw
OUT=public/data
BBOX=-77.20,-12.30,-76.80,-11.80
PM_BUILD=20261218
PBF_URL=https://download.geofabrik.de/south-america/peru-latest.osm.pbf

.PHONY: data fetch extract graph tiles clean-data
data: fetch extract graph

fetch:
	mkdir -p $(RAW)
	curl -L -o $(RAW)/peru-latest.osm.pbf $(PBF_URL)
	sha256sum $(RAW)/peru-latest.osm.pbf | tee $(RAW)/peru-latest.osm.pbf.sha256

extract:
	osmium extract --bbox $(BBOX) --strategy complete_ways -o $(RAW)/lima.osm.pbf --overwrite $(RAW)/peru-latest.osm.pbf

graph:
	python3 scripts/build_graph.py $(RAW)/lima.osm.pbf $(OUT)

# Basemap PMTiles: ver docs/DATA_SOURCES.md (requiere pmtiles CLI o planetiler).
tiles:
	# Requiere go-pmtiles (go install github.com/protomaps/go-pmtiles@latest). Ajustar fecha del build.
	pmtiles extract https://build.protomaps.com/$(PM_BUILD).pmtiles public/tiles/lima.pmtiles --bbox=$(BBOX) --maxzoom=15

clean-data:
	rm -rf $(RAW)
