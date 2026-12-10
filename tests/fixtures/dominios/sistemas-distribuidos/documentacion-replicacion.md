# Harbor replication guide

Harbor is an invented key-value store used only in these examples.

## Write path

A write is acknowledged once a majority of replicas has stored it.

A replica that falls behind by more than ten thousand entries is removed from the majority count until it catches up.

## Reads

A follower read may return a value that is stale by at most one lease period.
