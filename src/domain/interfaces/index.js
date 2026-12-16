const NOOP_LOGGER = {
    error() { },
    warn() { },
    info() { },
    log() { },
    debug() { },
    trace() { },
    registerSecret() {
        return () => { };
    },
};
let activeDomainLogger = NOOP_LOGGER;
let activeDomainHostProvider = null;
let activeDomainSecurityGuard = null;
export function registerDomainLogger(logger) {
    activeDomainLogger = logger;
}
export function getDomainLogger() {
    return activeDomainLogger;
}
export function registerDomainHostProvider(provider) {
    activeDomainHostProvider = provider;
}
export function getHostProvider() {
    if (!activeDomainHostProvider) {
        throw new Error("HostProvider is not initialized. Call HostProvider.initialize() first.");
    }
    return activeDomainHostProvider;
}
export function registerDomainSecurityGuard(guard) {
    activeDomainSecurityGuard = guard;
}
export function getSecurityGuard() {
    if (!activeDomainSecurityGuard) {
        throw new Error("SecurityGuard is not registered.");
    }
    return activeDomainSecurityGuard;
}
//# sourceMappingURL=index.js.map