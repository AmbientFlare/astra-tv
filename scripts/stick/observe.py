"""Read-only process and system memory sampling for an attached Vega device."""
import argparse
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from typing import Dict, Optional

DEFAULT_APP_ID = "com.astra.tv.main"
APP_ID_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)+$")


def valid_app_id(app_id: str) -> bool:
    return bool(APP_ID_PATTERN.fullmatch(app_id))


def parse_smaps_rollup(text: str) -> Dict[str, Optional[int]]:
    wanted = {"Rss", "Pss", "Private_Clean", "Private_Dirty", "Threads",
              "Pss_Anon", "Pss_File", "Pss_Shmem", "SwapPss"}
    result: Dict[str, Optional[int]] = {key: None for key in wanted}
    for line in text.splitlines():
        match = re.match(r"^(Rss|Pss|Private_Clean|Private_Dirty|Threads|Pss_Anon|Pss_File|Pss_Shmem|SwapPss):\s+(\d+)(?:\s+kB)?$", line)
        if match:
            result[match.group(1)] = int(match.group(2))
    return result


def parse_proc_stat(text: str) -> Dict[str, Optional[int]]:
    # comm is parenthesized and may contain spaces or ')' characters.
    close = text.rfind(")")
    if close < 0:
        return {"pid": None, "process_state": None, "utime_ticks": None,
                "stime_ticks": None, "start_ticks": None}
    try:
        pid = int(text[:text.index(" ")])
        fields = text[close + 1:].split()  # starts with field 3 (state)
        return {"pid": pid, "process_state": fields[0],
                "utime_ticks": int(fields[11]), "stime_ticks": int(fields[12]),
                "start_ticks": int(fields[19])}
    except (ValueError, IndexError):
        return {"pid": None, "process_state": None, "utime_ticks": None,
                "stime_ticks": None, "start_ticks": None}


def parse_meminfo(text: str) -> Dict[str, Optional[int]]:
    wanted = {"MemTotal", "MemFree", "MemAvailable", "Buffers", "Cached", "SwapTotal", "SwapFree"}
    result: Dict[str, Optional[int]] = {key: None for key in wanted}
    for line in text.splitlines():
        match = re.match(r"^(\w+):\s+(\d+)(?:\s+kB)?$", line)
        if match and match.group(1) in wanted:
            result[match.group(1)] = int(match.group(2))
    return result


def parse_status(text: str) -> Dict[str, Optional[int]]:
    match = re.search(r"^Threads:\s+(\d+)\s*$", text, re.M)
    return {"Threads": int(match.group(1)) if match else None}


# Approximate thread roles from known platform comm prefixes. Unknown names
# never leave the parser. These are thread counts, not instance counts.
ROLES = {k: re.compile(pattern, re.I) for k, pattern in {
    'audio': 'audio',
    'decoder': 'viddec|gst_loop|multiqueu|demux|mpv2|mediacodec',
    'network': 'curl|network|http|dns|socket|cronet',
    'render': 'gwsi|skthread|render|compositor|bq-session|vulkan',
    'js': 'jsthread|hermes|react|javascript',
}.items()}


def thread_counts(lines):
    totals = dict.fromkeys([*ROLES, 'other'], 0)
    for line in lines.splitlines()[:256]:
        if line.strip():
            role = next((k for k, rx in ROLES.items() if rx.search(line)), 'other')
            totals[role] += 1
    return totals


def parse_snapshot(text: str) -> Dict[str, object]:
    sections = {"smaps_rollup": "", "stat": "", "meminfo": "", "status": ""}
    current = None
    for line in text.splitlines():
        if line in ("__ASTRA_SMAPS_ROLLUP__", "__ASTRA_STAT__", "__ASTRA_MEMINFO__", "__ASTRA_STATUS__", "__ASTRA_THREADS__"):
            current = line.removeprefix("__ASTRA_").removesuffix("__").lower()
        elif current:
            sections[current] = sections.get(current, "") + line + "\n"
    app = parse_smaps_rollup(sections["smaps_rollup"])
    app.update(parse_proc_stat(sections["stat"]))
    app.update(parse_status(sections["status"]))
    if sections.get("threads", "").strip():
        app.update(thread_counts(sections["threads"]))
    return {"app": app, "system": parse_meminfo(sections["meminfo"])}


def sample(serial: str, app_id: str, timeout: int = 30, extended: bool = False) -> Dict[str, object]:
    # Component shell is read-only; no app lifecycle or input commands are issued.
    remote = (
        "echo __ASTRA_SMAPS_ROLLUP__; cat /proc/2/smaps_rollup 2>/dev/null; "
        "echo __ASTRA_STAT__; cat /proc/2/stat 2>/dev/null; "
        "echo __ASTRA_STATUS__; cat /proc/2/status 2>/dev/null; "
        "echo __ASTRA_MEMINFO__; cat /proc/meminfo 2>/dev/null"
    )
    if extended:
        remote += "; echo __ASTRA_THREADS__; cat /proc/2/task/*/comm 2>/dev/null | head -n 256"
    started = time.monotonic_ns()
    proc = subprocess.run(["vda", "-s", serial, "shell", "-c", app_id, remote],
                          capture_output=True, text=True, timeout=timeout, check=False)
    ended = time.monotonic_ns()
    if proc.returncode:
        raise RuntimeError((proc.stderr or proc.stdout or "vda shell failed").strip())
    parsed = parse_snapshot(proc.stdout)
    parsed.update({"app_id": app_id,
                   "monotonic_start_ns": started, "monotonic_end_ns": ended,
                   "elapsed_ms": round((ended-started)/1e6, 3),
                   "utc": datetime.now(timezone.utc).isoformat()})
    app = parsed["app"]
    app["available"] = app.get("pid") is not None and app.get("Rss") is not None
    return parsed


def run_observer(serial: Optional[str], app_id: str, count: int = 12,
                 interval: float = 5.0, output_path: Optional[str] = None, extended: bool = False) -> int:
    if not serial:
        print("--observe requires ASTRA_STICK", file=sys.stderr)
        return 2
    if not valid_app_id(app_id):
        print("--app-id must be a package/component identifier", file=sys.stderr)
        return 2
    if count <= 0 or interval <= 0:
        print("--count and --interval must be positive", file=sys.stderr)
        return 2
    if output_path:
        path = output_path
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    else:
        out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
                               "tmp", "stick-test")
        os.makedirs(out_dir, exist_ok=True)
        path = os.path.join(out_dir, "observe-%s.jsonl" % time.strftime("%Y%m%d-%H%M%S"))
    print("Read-only samples for %s; JSONL: %s" % (app_id, path))
    print("Sampling %d times, %.1f seconds apart; Ctrl-C stops sampling." % (count, interval))
    try:
        return main_loop(serial, app_id, path, count=count, interval=interval, extended=extended)
    except KeyboardInterrupt:
        return 130


def main_loop(serial: str, app_id: str, path: str, count: int = 12,
              interval: float = 5.0, extended: bool = False) -> int:
    available = 0
    with open(path, "a", encoding="utf-8",
              opener=lambda name, flags: os.open(name, flags, 0o600)) as out:
        for index in range(count):
            try:
                row = sample(serial, app_id, extended=extended)
                row["sample"] = index + 1
            except (RuntimeError, subprocess.TimeoutExpired) as exc:
                row = {"sample": index + 1, "app_id": app_id,
                       "monotonic_ns": time.monotonic_ns(), "error": "[device] " + type(exc).__name__}
            if row.get("app", {}).get("available"):
                available += 1
            out.write(json.dumps(row, sort_keys=True) + "\n")
            out.flush()
            print("sample %d/%d: %s" % (index + 1, count,
                  "app present" if row.get("app", {}).get("available") else
                  row.get("error", "app stats unavailable")))
            if index + 1 < count:
                time.sleep(interval)
    if available == 0:
        print("No app process stats were available in any sample.", file=sys.stderr)
        return 1
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Read-only Vega app memory sampler")
    parser.add_argument("--serial", default=os.environ.get("ASTRA_STICK"),
                        help="connected device serial (defaults to ASTRA_STICK)")
    parser.add_argument("--app-id", default=DEFAULT_APP_ID)
    parser.add_argument("--count", type=int, default=12)
    parser.add_argument("--interval", type=float, default=5.0)
    parser.add_argument("--extended", action="store_true", help="aggregate bounded thread roles")
    parser.add_argument("--output", help="JSONL output path")
    args = parser.parse_args()
    if not valid_app_id(args.app_id):
        parser.error("--app-id must be a package/component identifier")
    if args.count <= 0 or args.interval <= 0:
        parser.error("--count and --interval must be positive")
    return run_observer(args.serial, args.app_id, args.count, args.interval,
                        args.output, args.extended)


if __name__ == "__main__":
    raise SystemExit(main())
