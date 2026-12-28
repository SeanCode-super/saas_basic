package com.saasbasics.platform.common.auth;

/** Runs inside the transaction locking the team. Any incomplete transfer aborts removal. */
@FunctionalInterface
public interface WorkspaceDepartureGuard {
    void handOver(long tenant, long departingUser, long leaderUser);
}
