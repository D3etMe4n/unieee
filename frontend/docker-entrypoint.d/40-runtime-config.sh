#!/bin/sh
set -eu

demo_mode="false"
if [ "${UNIEEE_DEMO_ENABLED:-false}" = "true" ]; then
  demo_mode="true"
fi

printf 'window.__UNIEEE_CONFIG__ = { demoMode: %s };\n' "$demo_mode" > /tmp/runtime-config.js
