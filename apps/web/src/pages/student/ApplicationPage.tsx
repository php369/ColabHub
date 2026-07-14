/**
 * P3 — the legacy 2900-line monolith (which still spoke the removed
 * `idp-student`/`urop-student` role dialect and the pre-P1 projectType API)
 * was replaced by the split-flow module in ./application. This file keeps the
 * route-facing export name stable for App.tsx's lazy import.
 */
export { ApplicationPhasePage as ApplicationPage } from './application';
