# Map Pathfinding Visualizer

Interactive web application for visualizing pathfinding algorithms on real‑world maps, built with modern JavaScript tooling and deployed to production.  
Live demo: https://map-pathfinding-visualizer.vercel.app/

## High‑level overview

This project lets users select locations on a map and see how different pathfinding approaches traverse the graph to find optimal or near‑optimal routes.  
It includes satellite and 3D globe views to better understand how algorithms behave on realistic geographic data.

## Why this project is relevant

- Demonstrates system design of a full‑stack‑style frontend app (state management, modular components, API integration patterns).
- Showcases experience with mapping, geospatial visualization, and algorithm implementation, which are common in logistics, routing, and infra tooling.
- Built and iterated as a production‑ready app, including deployment, performance considerations, and UI/UX polish.

## Features

- Interactive map where users can set start and end points.
- Visualization of pathfinding process (visited nodes, frontier, final path).
- Satellite view and 3D globe view for more realistic geography.
- Configurable algorithm parameters (e.g., heuristics, weights, speed of animation – adjust based on your actual UI).
- Deployed with CI‑style deployment hooks on Vercel.

## Tech stack

- Language: JavaScript (ES6+)
- Framework / Tooling: Vite, Node.js‑based tooling (from `package.json`)
- Styling: SCSS
- Build & Dev: Vite config (`vite.config.js`), ESLint (`.eslintrc.cjs`), EditorConfig
- Hosting: Vercel (production deployment)
- (Add here any map SDKs you use, e.g. Mapbox, Leaflet, Google Maps)

## Algorithms

Describe the ones you actually implemented, for example:

- Dijkstra’s algorithm for shortest paths on weighted graphs.
- A* search with tunable heuristics (e.g., Euclidean / Manhattan distance).
- (Optional) Breadth‑First Search for unweighted grids / graphs.

For each, you can later add one sentence on how you optimized the visualization (e.g., batching renders, limiting re‑paints).

## Architecture

- Component‑based UI split under `src/` for map, controls, and visualization logic.
- Separation of algorithm logic from rendering: pathfinding runs on abstract graph structures, then results are passed to the UI layer.
- Config files and environment separation via Vite for development vs production.

## Getting started

```bash
# Install dependencies
npm install

# Start dev server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
