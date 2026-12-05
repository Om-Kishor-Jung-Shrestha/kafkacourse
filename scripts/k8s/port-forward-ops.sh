#!/usr/bin/env bash
# Alternative to the public *.ops.<domain> addresses: opens every operator UI on localhost through `kubectl port-forward`
# (nothing exposed, no WAF / basic-auth needed). Ctrl-C stops them all.
#   Grafana http://localhost:3300   Prometheus http://localhost:9090   Kafka UI http://localhost:8090   RedisInsight http://localhost:5540
#   Adminer http://localhost:8081   Alloy http://localhost:12345       Dapr dashboard http://localhost:8082   Argo CD https://localhost:8443
set -euo pipefail
pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true' EXIT INT TERM
fwd() { kubectl -n "$1" port-forward "svc/$2" "$3:$4" --address 127.0.0.1 >/dev/null & pids+=($!); printf '  %-14s http://localhost:%s\n' "$2" "$3"; }
echo "Forwarding (Ctrl-C to stop):"
fwd monitoring grafana 3300 3000
fwd monitoring prometheus 9090 9090
fwd monitoring alertmanager 9093 9093
fwd monitoring kafka-ui 8090 8080
fwd monitoring redisinsight 5540 5540
fwd monitoring adminer 8081 8080
fwd monitoring alloy 12345 12345
fwd dapr-system dapr-dashboard 8082 8080
fwd argocd argocd-server 8443 443
echo "  (argocd-server is https://localhost:8443)"
wait
