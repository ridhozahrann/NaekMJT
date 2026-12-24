import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const routes = JSON.parse(await readFile(new URL('../src/data/routes.json', import.meta.url), 'utf8'));
const directions = routes.corridors.flatMap((corridor) => corridor.directions);
const stopsById = new Map(directions.flatMap((direction) => direction.stops.map((stop) => [stop.id, stop])));
const output = { directions: {}, transfers: {} };
const shapeFile = new URL('../src/data/route-shapes.json', import.meta.url);
const previous = process.argv.includes('--reuse-existing')
  ? await readFile(shapeFile, 'utf8').then(JSON.parse, () => ({ directions: {}, transfers: {} }))
  : { directions: {}, transfers: {} };

const CAR_ROUTER = 'https://routing.openstreetmap.de/routed-car/route/v1/driving/';
const FOOT_ROUTER = 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/';
const MAX_BUS_SNAP_METERS = 100;
const MAX_WALK_SNAP_METERS = 75;
const WALK_PAIRS_PER_REQUEST = 12;
const REQUEST_INTERVAL_MS = 1200;
let lastRequestStarted = 0;

// The transcript explicitly requires these four motorway legs.
const tollLegs = new Map([
  ['spbu-pasir-koja-1-to-soreang', { road: /Tol Soreang|Soroja/i }],
  ['hotel-soreang-b-1-to-leuwipanjang', { road: /Tol Soreang|Soroja/i }],
  ['spbu-moh-toha-5-to-jatinangor', { road: /Tol Padalarang|Padaleunyi/i }],
  ['cileunyi-b-5-to-dipatiukur', {
    road: /Tol Padalarang|Padaleunyi/i,
    // OSRM's westbound motorway snap (heading 270 degrees), not a passenger stop.
    via: [-6.968428, 107.679107],
  }],
]);

function pointFor(stop) {
  return stop.lat === null || stop.lng === null ? null : [stop.lat, stop.lng];
}

function pointKey(point) {
  return point.join(',');
}

function transferKey(from, to) {
  return `${pointKey(from)}>${pointKey(to)}`;
}

function metersBetween(a, b) {
  const latDifference = (b[0] - a[0]) * 111_195;
  const latitudeRadians = (a[0] + b[0]) * Math.PI / 360;
  const lngDifference = (b[1] - a[1]) * 111_195 * Math.cos(latitudeRadians);
  return Math.hypot(latDifference, lngDifference);
}

// Six decimal places preserve sub-meter coordinates in a compact encoded polyline.
function encodePolyline(points) {
  const previous = [0, 0];
  let encoded = '';
  for (const point of points) {
    for (let axis = 0; axis < 2; axis++) {
      const current = Math.round(point[axis] * 1_000_000);
      const delta = current - previous[axis];
      previous[axis] = current;
      let value = delta < 0 ? ~(delta << 1) : delta << 1;
      while (value >= 0x20) {
        encoded += String.fromCharCode((0x20 | (value & 0x1f)) + 63);
        value >>>= 5;
      }
      encoded += String.fromCharCode(value + 63);
    }
  }
  return encoded;
}

function polylineMeters(encoded) {
  const previous = [0, 0];
  let last = null;
  let meters = 0;
  let index = 0;
  while (index < encoded.length) {
    for (let axis = 0; axis < 2; axis++) {
      let value = 0;
      let shift = 0;
      let byte;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        value |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);
      previous[axis] += value & 1 ? ~(value >> 1) : value >> 1;
    }
    const point = previous.map((coordinate) => coordinate / 1_000_000);
    if (last) meters += metersBetween(last, point);
    last = point;
  }
  return Math.round(meters);
}

async function requestRoute(endpoint, points, continueStraight) {
  const coordinates = points.map(([lat, lng]) => `${lng},${lat}`).join(';');
  const options = 'steps=true&overview=false&geometries=geojson&generate_hints=false';
  const url = `${endpoint}${coordinates}?${options}&continue_straight=${continueStraight}`;

  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(Math.max(0, REQUEST_INTERVAL_MS - (Date.now() - lastRequestStarted)));
    lastRequestStarted = Date.now();

    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'NaekMJT/0.1 (https://github.com/ridhozahrann/NaekMJT)' },
        signal: AbortSignal.timeout(45_000),
      });
      if (response.status === 429 || response.status >= 500) {
        throw new Error(`OSRM temporarily unavailable (HTTP ${response.status})`);
      }
      const result = await response.json();
      if (result.code === 'NoRoute' || result.code === 'NoSegment') return null;
      if (!response.ok || result.code !== 'Ok') {
        throw new Error(`OSRM returned ${result.code ?? response.status}`);
      }
      if (result.routes[0].legs.length !== points.length - 1) {
        throw new Error('Unexpected number of OSRM route legs');
      }
      return result;
    } catch (error) {
      if (attempt === 2) throw error;
      await sleep(2000 * (attempt + 1));
    }
  }
}

function extractLeg(result, index, maxSnapMeters, endIndex = index + 1) {
  const from = result.waypoints[index];
  const to = result.waypoints[endIndex];
  if (from.distance > maxSnapMeters || to.distance > maxSnapMeters) return null;

  const points = [];
  for (const step of result.routes[0].legs.slice(index, endIndex).flatMap((leg) => leg.steps)) {
    for (const [lng, lat] of step.geometry.coordinates) {
      const point = [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
      if (points.length === 0 || pointKey(points.at(-1)) !== pointKey(point)) {
        points.push(point);
      }
    }
  }

  return points.length >= 2 ? encodePolyline(points) : null;
}

async function fillRideLegs(direction, points, legs, start, end) {
  if (end - start < 2) return;
  const expanded = [points[start]];
  const indices = [0];
  for (let index = start; index < end - 1; index++) {
    const requirement = tollLegs.get(direction.stops[index].id);
    if (requirement?.via) expanded.push(requirement.via);
    expanded.push(points[index + 1]);
    indices.push(expanded.length - 1);
  }
  const result = await requestRoute(CAR_ROUTER, expanded, true);
  if (result) {
    for (let index = start; index < end - 1; index++) {
      const first = indices[index - start];
      const last = indices[index - start + 1];
      const requirement = tollLegs.get(direction.stops[index].id);
      if (requirement) {
        const motorwayMeters = result.routes[0].legs.slice(first, last)
          .flatMap((leg) => leg.steps)
          .filter((step) => requirement.road.test(step.name))
          .reduce((sum, step) => sum + step.distance, 0);
        if (motorwayMeters < 5000) throw new Error(`Required toll road missing: ${direction.stops[index].id}`);
        console.log(`  ${direction.id}: verified ${Math.round(motorwayMeters)} m on toll road`);
      }
      legs[index] = extractLeg(result, first, MAX_BUS_SNAP_METERS, last);
      if (requirement && !legs[index]) throw new Error(`Cannot map required toll leg: ${direction.stops[index].id}`);
    }
    return;
  }
  // A disconnected waypoint must not prevent the rest of the direction from being mapped.
  if (end - start === 2) {
    if (tollLegs.has(direction.stops[start].id)) throw new Error(`No route on required toll leg: ${direction.stops[start].id}`);
    return;
  }
  const middle = start + Math.floor((end - start) / 2);
  await fillRideLegs(direction, points, legs, start, middle + 1);
  await fillRideLegs(direction, points, legs, middle, end);
}

for (const direction of directions) {
  const stops = direction.stops.map((stop) => [stop.id, stop.lat, stop.lng]);
  const cached = previous.directions[direction.id];
  const requiresToll = direction.stops.some((stop) => tollLegs.has(stop.id));
  if (cached && !requiresToll && JSON.stringify(cached.stops) === JSON.stringify(stops)) {
    output.directions[direction.id] = cached;
    console.log(`${direction.id}: unchanged`);
    continue;
  }
  const points = direction.stops.map(pointFor);
  const legs = Array(points.length - 1).fill(null);
  let start = 0;

  for (let index = 0; index <= points.length; index++) {
    if (index === points.length || points[index] === null) {
      await fillRideLegs(direction, points, legs, start, index);
      start = index + 1;
    }
  }

  output.directions[direction.id] = {
    stops,
    legs,
  };
  console.log(`${direction.id}: ${legs.filter(Boolean).length}/${legs.length} ride legs`);
}

// Each triplet requests both walking directions for a public stop pair.
// Group nearby pairs so the surplus connecting legs stay short.
const walkPairs = new Map();
for (const transfer of routes.transfers) {
  const from = pointFor(stopsById.get(transfer.fromStopId));
  const to = pointFor(stopsById.get(transfer.toStopId));
  if (!from || !to || pointKey(from) === pointKey(to)) continue;
  const [first, second] = pointKey(from) < pointKey(to) ? [from, to] : [to, from];
  const forward = transferKey(first, second);
  const reverse = transferKey(second, first);
  if (previous.transfers[forward] && previous.transfers[reverse]) {
    output.transfers[forward] = previous.transfers[forward];
    output.transfers[reverse] = previous.transfers[reverse];
    continue;
  }
  walkPairs.set(transferKey(first, second), [first, second]);
}

const orderedWalkPairs = [...walkPairs.values()].sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1]);

async function fillWalkPaths(pairs) {
  const points = pairs.flatMap(([from, to]) => [from, to, from]);
  const result = await requestRoute(FOOT_ROUTER, points, false);
  if (!result) {
    if (pairs.length === 1) return;
    const middle = Math.floor(pairs.length / 2);
    await fillWalkPaths(pairs.slice(0, middle));
    await fillWalkPaths(pairs.slice(middle));
    return;
  }

  let added = 0;
  for (const [index, [from, to]] of pairs.entries()) {
    const forward = extractLeg(result, index * 3, MAX_WALK_SNAP_METERS);
    const reverse = extractLeg(result, index * 3 + 1, MAX_WALK_SNAP_METERS);
    // Ignore unreasonable pedestrian detours caused by bad stop positions or gaps in the network.
    const maximumDistance = Math.max(250, metersBetween(from, to) * 4);
    if (forward && result.routes[0].legs[index * 3].distance <= maximumDistance) {
      output.transfers[transferKey(from, to)] = forward;
      added++;
    }
    if (reverse && result.routes[0].legs[index * 3 + 1].distance <= maximumDistance) {
      output.transfers[transferKey(to, from)] = reverse;
      added++;
    }
  }
  console.log(`Walk paths: ${added}/${pairs.length * 2}`);
}

for (let index = 0; index < orderedWalkPairs.length; index += WALK_PAIRS_PER_REQUEST) {
  await fillWalkPaths(orderedWalkPairs.slice(index, index + WALK_PAIRS_PER_REQUEST));
}

const directionJson = Object.entries(output.directions).map(([id, direction]) => {
  const stops = direction.stops.map((stop) => `        ${JSON.stringify(stop)}`).join(',\n');
  const legs = direction.legs.map((leg) => `        ${JSON.stringify(leg)}`).join(',\n');
  return `    ${JSON.stringify(id)}: {\n      "stops": [\n${stops}\n      ],\n      "legs": [\n${legs}\n      ]\n    }`;
}).join(',\n');
const transferJson = Object.entries(output.transfers)
  .map(([key, points]) => `    ${JSON.stringify(key)}: ${JSON.stringify(points)}`)
  .join(',\n');
const json = `{\n  "directions": {\n${directionJson}\n  },\n  "transfers": {\n${transferJson}\n  }\n}\n`;
await writeFile(shapeFile, json, 'utf8');
// A lightweight index lets route planning use road distances without loading map geometry.
const distances = { rides: {}, transfers: {} };
for (const direction of Object.values(output.directions)) {
  for (const [index, leg] of direction.legs.entries()) {
    if (!leg) continue;
    const from = direction.stops[index];
    const to = direction.stops[index + 1];
    distances.rides[`${from.join(',')}>${to.join(',')}`] = polylineMeters(leg);
  }
}
for (const [key, encoded] of Object.entries(output.transfers)) {
  distances.transfers[key] = polylineMeters(encoded);
}
await writeFile(new URL('../src/data/route-distances.json', import.meta.url), JSON.stringify(distances, null, 2) + '\n', 'utf8');
console.log(`Generated ${Object.keys(output.directions).length} directions, ${Object.keys(output.transfers).length} walking paths.`);
