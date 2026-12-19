"""RAFI desktop companion: a lightweight, no-chat floating robot overlay.

The overlay does not access the camera, microphone, screen contents, or files.
Those capabilities must be added as separate, explicit user-controlled features.
"""
from __future__ import annotations

import math
import random
import sys
from PySide6.QtCore import QPoint, QPointF, Qt, QTimer
from PySide6.QtGui import QAction, QColor, QCursor, QPainter, QPen, QBrush
from PySide6.QtWidgets import QApplication, QMenu, QWidget


class RobotOverlay(QWidget):
    WIDTH = 220
    HEIGHT = 220

    def __init__(self) -> None:
        super().__init__()
        self.setWindowTitle("RAFI Desktop Companion")
        self.setFixedSize(self.WIDTH, self.HEIGHT)
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.Tool
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self.setMouseTracking(True)

        self._phase = 0.0
        self._blink = 0.0
        self._wave = 0.0
        self._drag_offset: QPoint | None = None

        self._animation = QTimer(self)
        self._animation.timeout.connect(self._tick)
        self._animation.start(33)

        self._blink_timer = QTimer(self)
        self._blink_timer.setSingleShot(True)
        self._blink_timer.timeout.connect(self._do_blink)
        self._schedule_blink()

        self._place_near_webcam()

    def _place_near_webcam(self) -> None:
        screen = QApplication.primaryScreen()
        if screen is None:
            return
        area = screen.availableGeometry()
        self.move(area.center().x() - self.WIDTH // 2, area.top() + 12)

    def _schedule_blink(self) -> None:
        self._blink_timer.start(random.randint(1900, 4300))

    def _do_blink(self) -> None:
        self._blink = 1.0
        QTimer.singleShot(135, self._finish_blink)

    def _finish_blink(self) -> None:
        self._blink = 0.0
        self._schedule_blink()
        self.update()

    def _tick(self) -> None:
        self._phase += 0.075
        self._wave += 0.12
        self.update()

    def mousePressEvent(self, event) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self._drag_offset = event.globalPosition().toPoint() - self.frameGeometry().topLeft()
            event.accept()
        elif event.button() == Qt.MouseButton.RightButton:
            self._show_menu(event.globalPosition().toPoint())
            event.accept()

    def mouseMoveEvent(self, event) -> None:
        if self._drag_offset is not None and event.buttons() & Qt.MouseButton.LeftButton:
            self.move(event.globalPosition().toPoint() - self._drag_offset)
            event.accept()
            return
        super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event) -> None:
        self._drag_offset = None
        super().mouseReleaseEvent(event)

    def _show_menu(self, position: QPoint) -> None:
        menu = QMenu(self)
        move_action = QAction("Move near webcam", self)
        move_action.triggered.connect(self._place_near_webcam)
        pause_action = QAction("Pause animation" if self._animation.isActive() else "Resume animation", self)
        pause_action.triggered.connect(self._toggle_animation)
        exit_action = QAction("Exit RAFI Companion", self)
        exit_action.triggered.connect(QApplication.quit)
        menu.addAction(move_action)
        menu.addAction(pause_action)
        menu.addSeparator()
        menu.addAction(exit_action)
        menu.exec(position)

    def _toggle_animation(self) -> None:
        if self._animation.isActive():
            self._animation.stop()
        else:
            self._animation.start(33)

    def paintEvent(self, _event) -> None:
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        bob = math.sin(self._phase) * 4.0
        cx = self.WIDTH / 2
        cy = 106 + bob

        # Soft shadow
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(QColor(0, 0, 0, 38))
        painter.drawEllipse(QPointF(cx, 198 + bob), 62, 8)

        # Ears / antenna-like side fins
        painter.setBrush(QColor("#f8f8fb"))
        painter.setPen(QPen(QColor("#c9c9ce"), 1.8))
        painter.drawRoundedRect(27, 77 + bob, 25, 65, 12, 12)
        painter.drawRoundedRect(168, 77 + bob, 25, 65, 12, 12)

        # Top fins
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(QColor("#f8f8fb"))
        painter.drawRoundedRect(51, 15 + bob, 27, 55, 10, 10)
        painter.drawRoundedRect(142, 15 + bob, 27, 55, 10, 10)

        # Main shell and dark display
        painter.setPen(QPen(QColor("#d0d0d5"), 2))
        painter.setBrush(QColor("#fbfbfd"))
        painter.drawRoundedRect(36, 38 + bob, 148, 139, 63, 63)
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(QColor("#111115"))
        painter.drawRoundedRect(49, 54 + bob, 122, 107, 43, 43)

        # Eyes follow the pointer while remaining inside the display.
        local_mouse = self.mapFromGlobal(QCursor.pos())
        gaze_x = max(-4.0, min(4.0, (local_mouse.x() - cx) / 28.0))
        gaze_y = max(-3.0, min(3.0, (local_mouse.y() - cy) / 28.0))
        eye_y = 91 + bob
        eye_color = QColor("#e7f5ff")
        painter.setBrush(eye_color)
        if self._blink > 0:
            painter.drawRoundedRect(QPointF(72, eye_y + bob * 0.1), 17, 3, 2, 2)
            painter.drawRoundedRect(QPointF(132, eye_y + bob * 0.1), 17, 3, 2, 2)
        else:
            painter.drawRoundedRect(QPointF(72 + gaze_x, eye_y + gaze_y), 17, 19, 7, 7)
            painter.drawRoundedRect(QPointF(132 + gaze_x, eye_y + gaze_y), 17, 19, 7, 7)

        # Cheeks
        painter.setBrush(QColor("#bd6882"))
        painter.drawEllipse(QPointF(64, 126 + bob), 5.5, 5.5)
        painter.drawEllipse(QPointF(140, 126 + bob), 5.5, 5.5)

        # Friendly curved smile
        painter.setBrush(QColor("#e7f5ff"))
        painter.drawRoundedRect(82, 127 + bob, 56, 5, 2, 2)
        painter.drawEllipse(QPointF(cx, 129 + bob), 18, 10)

        # Small waving arm on the upper-right side
        arm_angle = math.sin(self._wave) * 0.22
        painter.save()
        painter.translate(174, 107 + bob)
        painter.rotate(math.degrees(arm_angle) - 18)
        painter.setPen(QPen(QColor("#d0d0d5"), 1.6))
        painter.setBrush(QColor("#fbfbfd"))
        painter.drawRoundedRect(0, -7, 22, 14, 7, 7)
        painter.restore()
        painter.end()


def main() -> int:
    app = QApplication(sys.argv)
    app.setApplicationName("RAFI Desktop Companion")
    robot = RobotOverlay()
    robot.show()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
