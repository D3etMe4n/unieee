#!/bin/sh
set -eu

CONF_FILE="/tmp/enrollment-primary.conf"
TMP_FILE="/tmp/enrollment-primary.conf.tmp"
CACHE_DIR="/var/cache/nginx/catalog"
SEATS_CACHE_DIR="/var/cache/nginx/seats"

mkdir -p "$CACHE_DIR" "$SEATS_CACHE_DIR"
chown -R nginx:nginx "$CACHE_DIR" "$SEATS_CACHE_DIR" 2>/dev/null || true

write_upstream_conf() {
    primary_host="$1"
    secondary_host="$2"
    read_host="$3"
    cat > "$TMP_FILE" <<EOF
set \$enrollment_primary http://${primary_host}:8081;
set \$enrollment_secondary http://${secondary_host}:8081;
set \$enrollment_read_upstream http://${read_host}:8081;
EOF
    mv "$TMP_FILE" "$CONF_FILE"
}

probe_readyz() {
    host="$1"
    timeout -s KILL 1 wget -T 1 -qO- "http://${host}:8081/readyz" 2>/dev/null || true
}

promote_node() {
    host="$1"
    if [ -n "${INTERNAL_OPS_TOKEN:-}" ]; then
        timeout -s KILL 3 wget -T 3 -qO- --post-data="" --header="x-internal-ops-token: ${INTERNAL_OPS_TOKEN}" "http://${host}:8081/internal/promote" 2>/dev/null || true
    else
        timeout -s KILL 3 wget -T 3 -qO- --post-data="" "http://${host}:8081/internal/promote" 2>/dev/null || true
    fi
}

demote_node() {
    host="$1"
    if [ -n "${INTERNAL_OPS_TOKEN:-}" ]; then
        timeout -s KILL 2 wget -T 2 -qO- --post-data="" --header="x-internal-ops-token: ${INTERNAL_OPS_TOKEN}" "http://${host}:8081/internal/demote" 2>/dev/null || true
    else
        timeout -s KILL 2 wget -T 2 -qO- --post-data="" "http://${host}:8081/internal/demote" 2>/dev/null || true
    fi
}

is_ready_json() {
    printf "%s" "$1" | grep -q '"ready":true'
}

extract_role_json() {
    if printf "%s" "$1" | grep -q '"role":"ACTIVE"'; then
        echo "ACTIVE"
    elif printf "%s" "$1" | grep -q '"role":"STANDBY"'; then
        echo "STANDBY"
    else
        echo "UNKNOWN"
    fi
}

extract_epoch_json() {
    val=$(printf "%s" "$1" | tr -d '\n\r' | sed -n 's/.*"epoch"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' | head -n 1)
    if [ -n "$val" ]; then
        printf "%s\n" "$val"
    else
        echo "0"
    fi
}

# Always initialize default config synchronously before Nginx starts (core-profile safe).
write_upstream_conf "enrollment-engine-active" "enrollment-engine-standby" "enrollment-engine-standby"

# Background /readyz monitor: promotes healthy standby after 2 consecutive failures,
# never auto-fails back while the promoted primary remains healthy & ACTIVE, and
# splits read traffic to STANDBY only while STANDBY is READY (not syncing/dead).
(
    while [ ! -s /var/run/nginx.pid ]; do
        sleep 1
    done

    current_primary="enrollment-engine-active"
    current_secondary="enrollment-engine-standby"
    last_written_primary="$current_primary"
    last_written_secondary="$current_secondary"
    last_written_read="$current_secondary"
    primary_fails=0

    while :; do
        p_json=$(probe_readyz "$current_primary")
        s_json=$(probe_readyz "$current_secondary")

        if [ -z "$p_json" ] && [ -z "$s_json" ]; then
            # Hot-path cluster inactive (core profile)
            primary_fails=0
            sleep 2
            continue
        fi

        p_ready=false
        s_ready=false
        if is_ready_json "$p_json"; then
            p_ready=true
        fi
        if is_ready_json "$s_json"; then
            s_ready=true
        fi

        p_role=$(extract_role_json "$p_json")
        s_role=$(extract_role_json "$s_json")
        p_epoch=$(extract_epoch_json "$p_json")
        s_epoch=$(extract_epoch_json "$s_json")
        force_reload=false

        if [ "$p_ready" = "true" ] && [ "$p_role" = "ACTIVE" ] && [ "$s_ready" = "true" ] && [ "$s_role" = "ACTIVE" ]; then
            # Split-brain / handover window: keep higher-epoch node as primary, demote lower-epoch node.
            if [ "$s_epoch" -gt "$p_epoch" ]; then
                tmp_host="$current_primary"
                current_primary="$current_secondary"
                current_secondary="$tmp_host"
            fi
            demote_resp=$(demote_node "$current_secondary")
            s_role=$(extract_role_json "$demote_resp")
            if [ "$s_role" != "STANDBY" ]; then
                s_role="UNKNOWN"
                s_ready=false
            fi
            p_ready=true
            p_role="ACTIVE"
            primary_fails=0
            force_reload=true
        elif [ "$p_ready" = "true" ] && [ "$p_role" = "ACTIVE" ]; then
            # Current primary is healthy & ACTIVE: hold pin, never auto-failback to recovered standby.
            primary_fails=0
        elif [ "$p_ready" = "true" ] && [ "$p_role" = "STANDBY" ] && [ "$s_ready" = "true" ] && [ "$s_role" = "ACTIVE" ]; then
            # Fresh reset (e.g. prepare-registration) explicitly restored ACTIVE on secondary.
            tmp_host="$current_primary"
            current_primary="$current_secondary"
            current_secondary="$tmp_host"
            tmp_ready="$p_ready"
            p_ready="$s_ready"
            s_ready="$tmp_ready"
            tmp_role="$p_role"
            p_role="$s_role"
            s_role="$tmp_role"
            primary_fails=0
        elif [ "$p_ready" != "true" ]; then
            primary_fails=$((primary_fails + 1))
            if [ "$primary_fails" -ge 2 ] && [ "$s_ready" = "true" ]; then
                if [ "$s_role" != "ACTIVE" ]; then
                    prom_resp=$(promote_node "$current_secondary")
                    s_role=$(extract_role_json "$prom_resp")
                fi
                if [ "$s_role" = "ACTIVE" ]; then
                    old_primary="$current_primary"
                    current_primary="$current_secondary"
                    current_secondary="$old_primary"
                    demote_node "$old_primary" >/dev/null 2>&1 &
                    p_ready=true
                    s_ready=false
                    p_role="ACTIVE"
                    s_role="UNKNOWN"
                    primary_fails=0
                fi
            fi
        fi

        if [ "$p_ready" = "true" ] && [ "$s_ready" = "true" ] && [ "$s_role" = "STANDBY" ]; then
            desired_read="$current_secondary"
        elif [ "$p_ready" = "true" ]; then
            desired_read="$current_primary"
        elif [ "$s_ready" = "true" ]; then
            desired_read="$current_secondary"
        else
            desired_read="$current_primary"
        fi

        if [ "$force_reload" = "true" ] || \
           [ "$current_primary" != "$last_written_primary" ] || \
           [ "$current_secondary" != "$last_written_secondary" ] || \
           [ "$desired_read" != "$last_written_read" ]; then
            write_upstream_conf "$current_primary" "$current_secondary" "$desired_read"
            nginx -s reload >/dev/null 2>&1 || true
            last_written_primary="$current_primary"
            last_written_secondary="$current_secondary"
            last_written_read="$desired_read"
        fi

        if [ "$primary_fails" -eq 1 ] && [ "$s_ready" = "true" ]; then
            sleep 0.5
        else
            sleep 1
        fi
    done
) >/dev/null 2>&1 &
