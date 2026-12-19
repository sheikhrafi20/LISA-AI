# RAFI Desktop Companion

This is the first desktop-UI milestone for the existing LISA-AI repository.

## Included

- Small, frameless, always-on-top floating robot near the top-centre webcam area.
- No text or chat panel under the robot.
- Gentle floating animation, periodic blinking, waving arm, and pointer-following eyes.
- Drag with the left mouse button.
- Right-click menu to reposition, pause/resume animation, or exit.

## Not included yet

This overlay does not activate the webcam, record or identify people, capture the screen, lock Windows, modify files, install updates, or run arbitrary commands. Those require separate permission-aware modules and clear user controls. No files are deleted by this component.

## Windows setup

From the repository root in PowerShell:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r desktop_companion\requirements.txt
python desktop_companion\robot_overlay.py
```

If PowerShell blocks activation, run the app using the virtual environment interpreter directly:

```powershell
.\.venv\Scripts\python.exe -m pip install -r desktop_companion\requirements.txt
.\.venv\Scripts\python.exe desktop_companion\robot_overlay.py
```

The overlay is designed to be lightweight. It does not run a camera or screen-capture loop in the background.
