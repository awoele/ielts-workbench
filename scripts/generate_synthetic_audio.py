"""Generate the original tone-coded WAV used by the committed demo fixture."""

from __future__ import annotations

import argparse
import hashlib
import math
import struct
import wave
from pathlib import Path

SAMPLE_RATE = 16_000
AMPLITUDE = 8_000
TONE_SECONDS = 0.28
SHORT_GAP_SECONDS = 0.10
ITEM_GAP_SECONDS = 0.72
FREQUENCIES = {"1": 440.0, "2": 554.37, "3": 659.25, "4": 783.99}
ITEM_CODES = ("231", "142", "314", "423")


def _tone(frequency: float, seconds: float) -> bytes:
    count = round(SAMPLE_RATE * seconds)
    fade = max(1, round(SAMPLE_RATE * 0.015))
    frames = bytearray()
    for index in range(count):
        envelope = min(1.0, index / fade, (count - 1 - index) / fade)
        value = round(AMPLITUDE * max(0.0, envelope) * math.sin(2 * math.pi * frequency * index / SAMPLE_RATE))
        frames.extend(struct.pack("<h", value))
    return bytes(frames)


def _silence(seconds: float) -> bytes:
    return b"\x00\x00" * round(SAMPLE_RATE * seconds)


def build_frames() -> bytes:
    frames = bytearray(_silence(0.4))
    for item_index, code in enumerate(ITEM_CODES, start=1):
        # A short repeated 330 Hz cue identifies the next item number.
        for _ in range(item_index):
            frames.extend(_tone(330.0, 0.08))
            frames.extend(_silence(0.06))
        frames.extend(_silence(0.24))
        for digit_index, digit in enumerate(code):
            frames.extend(_tone(FREQUENCIES[digit], TONE_SECONDS))
            if digit_index < len(code) - 1:
                frames.extend(_silence(SHORT_GAP_SECONDS))
        frames.extend(_silence(ITEM_GAP_SECONDS))
    return bytes(frames)


def generate(output: Path) -> tuple[int, str]:
    output.parent.mkdir(parents=True, exist_ok=True)
    frames = build_frames()
    with wave.open(str(output), "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(SAMPLE_RATE)
        wav_file.writeframes(frames)
    payload = output.read_bytes()
    return len(payload), hashlib.sha256(payload).hexdigest()


def main() -> int:
    default_output = (
        Path(__file__).resolve().parents[1]
        / "data"
        / "fixtures"
        / "synthetic-four-skill-v1"
        / "media"
        / "listening-demo.wav"
    )
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=default_output)
    args = parser.parse_args()
    byte_count, digest = generate(args.output.resolve())
    print(f"{args.output}: {byte_count} bytes sha256={digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
