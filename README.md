# TEMPLE RELIC — 3D Endless Escape

A *Temple Run*-inspired 3D WebGL2 endless runner with **Webcam Hand & Finger Tracking**, **Voice Commands**, and **Trackpad/Touch Controls**.

## Launch (Required for Webcam & Microphone Permission)
```bash
cd /Users/baibhavkumar/Downloads/TempleRunner3D
python3 -m http.server 8080
```
Open **`http://127.0.0.1:8080`** in **Google Chrome** or **Safari** (browsers block camera/mic access if opened via `file://`).

## Control Modes (Quick Toggle on Main Menu or `⚙ SETTINGS`)
1. **📷 Camera Hand Tracking** *(Default)*
   - Uses your MacBook webcam (mirrored preview in bottom-right corner) with a green reticle locked onto your moving hand/finger.
   - Wave/move your hand **Left**, **Right**, **Up** (Jump), or **Down** (Slide).
2. **👆 Trackpad / Touch + Keyboard**
   - Slide finger on Mac trackpad/touchscreen or use `A`/`D`/`W`/`S` / Arrow Keys.
3. **🎙 Voice Commands Only**
   - Say **`"up"`** (or `"jump"`), **`"down"`** (or `"lay"` / `"slide"`), **`"left"`**, or **`"right"`**.
4. **⚡ All Sensors**
   - Enables Camera Hand + Trackpad/Touch + Voice + Keyboard simultaneously.

---

Made with Love By Baibhav Kumar
