"""Vercel WSGI entry point for the Boundary-Kita API."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from config.wsgi import application as app
