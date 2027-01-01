# 02 — 120 Hz Simcade Physics, Tracks & Replay Verification

Everything in `packages/shared` is pure TypeScript with **zero external side effects**. Both Daily Rally (`simulation.ts`) and Bengaluru Free Roam (`FreeRoamPhysics.ts`) share the exact same vehicle solver (`vehicle.ts`).

---

## 1. Fixed-Timestep Simulation & Interpolation

Frame rates vary from 30 Hz on low-end phones to 144 Hz on gaming monitors. Running physics directly with `dt` would make cars accelerate, turn, and collide differently on every device.

How GRAVELDAY solves this (`packages/shared/src/physics/vehicle.ts`):
- **Outer replay/input clock:** `FIXED_DT = 1 / 60` s (`packages/shared/src/constants.ts`).
- **Internal physics sub-step:** `stepCar()` executes **2 sub-steps** of `dt = FIXED_DT / 2 = 1 / 120` s per 60 Hz tick. At `300 km/h` (`83.3 m/s`), the car moves only `~0.69 m` per sub-step—small enough to prevent tunneling through city buildings or walls.
- **Tab-switch protection:** `frameDt(elapsed)` clamps outer frame deltas to `0.05 s` (`50 ms`) so switching browser tabs never causes a giant physics jump.
- **Visual smoothness:** Between physics ticks, `interpolate(prev, curr, alpha)` blends `(x, y, z, yaw, pitch, roll, wheelSpinRad)` using `alpha = acc / FIXED_DT`.

---

## 2. Data-Driven Vehicle Specs & Top Speed Math (`vehicleSpecs.ts`)

Instead of clamping speed with an artificial `if (speed > maxSpeed)` wall, `vehicleSpec(id, overrides)` in `packages/shared/src/physics/vehicleSpecs.ts` solves real physical parameters from `topSpeedKmh` (`80–320 km/h`):

1. **Aerodynamic Drag (`cdA`):**
   At target top speed $v_{\max} = \text{topSpeedKmh} / 3.6$, aerodynamic drag plus rolling resistance balances wheel power:
   $$0.5 \cdot \rho \cdot C_d A \cdot v_{\max}^2 = \frac{P_{\text{peak}}}{v_{\max}} - C_{rr} \cdot m \cdot g$$
2. **Auto-Scaled Final Drive (`finalDriveRatio`):**
   Scaled so 6th gear (`ratio = 0.74`) reaches `peakRpm = 6400` right at $v_{\max}$, keeping all 6 gears lively whether the user selects `City Cruise (120)` or `Custom (320)`.
3. **Soft Speed Taper:**
   A gentle torque taper in the final `3.5%` of $v_{\max}$ settles the car cleanly within `±1.5 km/h` of the target speed without an abrupt wall.
4. **Daily Rally Lock (`official`):**
   Daily Rally and multiplayer always use the frozen `official` spec (`vehicleSpec(1, { mode: "Rally", monsoon: false })`) regardless of cosmetic car selection, visual mood, or Free Roam sliders.

---

## 3. Tire Model, Weight Transfer & Assists (`vehicle.ts`)

Each `1/120 s` sub-step executes this sequence:

1. **Input & Steering Smoothing:**
   - Smooth buttons and keyboard use a progressive curve with faster centering and counter-steering. Analog steering tracks input directly outside its dead zone.
   - Speed-sensitive steering lock (`lockAngle(kmh)`): wide `38°` lock for tight city U-turns, tapering smoothly down to `6.5°` at `260+ km/h` for highway stability.
   - Optional counter-steer self-alignment (`Easy: 75%`, `Balanced: 50%`, `Pro: 15%`).
2. **Powertrain & 6-Speed Gearbox:**
   - Multi-point interpolated torque curve (`900` idle → `6400` peak → `7400` redline → soft limiter bounce).
   - Automatic upshifting scales with throttle (early shifts at light cruise throttle, late shifts near redline at full throttle) with `~90 ms` upshift torque cut and downshift RPM-match blip.
   - Natural brake-to-reverse: pressing brake while moving forward brakes cleanly to `0 km/h`, then holding brake for `150 ms` engages Reverse (`gear = -1`).
3. **Dynamic Weight Transfer:**
   - Longitudinal acceleration (`aLong`) shifts normal load between front and rear axles (enabling trail braking and launch squat).
   - Lateral acceleration (`aLat`) shifts load onto outside tires with tire load sensitivity.
   - Near-critically damped springs drive `bodyPitchRad`, `bodyRollRad`, and `suspensionCompression[4]` for the 3D chassis and camera.
4. **4-Wheel Pacejka Tire Curve + Friction Circle:**
   - Computes front/rear slip angles and lateral grip via a Pacejka-style curve in [handling.ts](../packages/shared/src/physics/handling.ts). Peak dry grip is near 10° of tyre slip.
   - Applies **ABS** (prevents front wheel lockup while braking so you can still steer), **TCS** (trims excess drive torque on wheelspin), **Handbrake** (drops rear lateral grip to initiate drifts), and the **Friction Circle** ($\sqrt{F_x^2 + F_y^2} \le F_{\max}$).
5. **Surface Multipliers (`surfaces`):**
   - `asphalt_dry` (`grip 1.00`), `asphalt_wet` (`0.72`), `gravel` (`0.74`), `curb` (`0.92` + rumble), `grass` (`0.58`).
6. **Tangential Wall-Sliding Collisions (`impact()`):**
   - Shallow impacts (`< 25°`) bleed `~8–20%` speed, preserve tangential flow, and align the nose along the wall instead of bouncing like a pinball or getting stuck.

---

## 4. Procedural Track Generation & Anti-Cheat Replay Verification

### Daily Stages (`packages/shared/src/track/`)
- **`archive.ts`**: Computes the current IST date (`rallyDate()`), rotating deterministically through 26 Bengaluru-themed stages.
- **`generator.ts`**: Uses a seeded PRNG (`prng.ts`) to build a closed Catmull-Rom spline with elevation, banking, road width, curvature, and 16 signed gates.
- **`query.ts`**: Spatial lookup returning nearest centerline point, lateral offset `d`, bank, slope, and surface (`dirt`, `shoulder`, `offtrack`).

### Replay Codec & Server Verification (`packages/shared/src/replay/`)
When a player finishes a ranked lap:
1. Every 60 Hz tick's input is quantized (`quantize()`) and packed into a compact binary buffer encoded as Base64 (`codec.ts`).
2. `capture()` produces a `Replay` object containing `physicsVersion` (currently `5`), `stageDate`, `seed`, `tickCount`, `claimedTimeMs`, `finalHash`, and `inputs`.
3. When submitted to `POST /api/laps`, the server runs `verifyReplay(r)` (`verifier.ts`):
   - Rejects mismatched `physicsVersion` or invalid stage seeds.
   - Re-simulates the entire lap from scratch on the server using `race(generate(stage))` with the locked `official` spec.
   - Confirms the car actually crossed all gates (`sim.finished === true`) and that the server's `sim.stateHash` matches the client's `finalHash` bit-for-bit.
   - Because visual moods, FPS, and local Free Roam sliders never touch `official` physics, legitimate runs always match while modified clients are rejected with `422`.
