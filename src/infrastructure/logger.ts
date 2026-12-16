/** [LAYER: INFRASTRUCTURE] */
import { type ILogger, type LogLevel, type LogSubscriber, registerDomainLogger } from "@domain/interfaces/index"

const REDACTED = "[REDACTED]"

const BEARER_PATTERN = /\b(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi
const URL_CREDS_PATTERN = /([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+:[^/\s@]+@)/gi
const TOKEN_PREFIX_PATTERN = /\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g
const KV_SECRET_PATTERN = /((?:api[_-]?key|access[_-]?token|refresh[_-]?token|secret|password|authorization)["']?\s*[:=]\s*["']?)([^\s"',;}{]+)/gi

function safeStringify(value: unknown): string {
	if (value instanceof Error) {
		return value.stack ?? value.message
	}
	const seen = new WeakSet<object>()
	try {
		return JSON.stringify(value, (_key, val) => {
			if (typeof val === "object" && val !== null) {
				if (seen.has(val)) {
					return "[Circular]"
				}
				seen.add(val)
			}
			return val
		})
	} catch {
		return String(value)
	}
}

/**
 * Redacts common credential patterns, URL basic-auth credentials, and explicitly registered secret values.
 */
function redactSensitiveText(input: string, registeredSecrets: ReadonlySet<string>): string {
	let output = input
	for (const secret of registeredSecrets) {
		if (secret.length >= 4 && output.includes(secret)) {
			output = output.split(secret).join(REDACTED)
		}
	}
	output = output.replace(BEARER_PATTERN, `$1${REDACTED}`)
	output = output.replace(URL_CREDS_PATTERN, `$1${REDACTED}@`)
	output = output.replace(TOKEN_PREFIX_PATTERN, REDACTED)
	output = output.replace(KV_SECRET_PATTERN, `$1${REDACTED}`)
	return output
}

/**
 * Lightweight subscriber-based logger with automatic sensitive-data redaction
 * and circular-reference-safe formatting.
 */
export class Logger {
	private static verbose = process.env.IS_DEV === "true"
	private static subscribers = new Set<LogSubscriber>()
	private static secrets = new Set<string>()

	private constructor() {}

	static setVerbose(verbose: boolean): void {
		Logger.verbose = verbose
	}

	static registerSecret(secret: string): () => void {
		if (secret && secret.length >= 4) {
			Logger.secrets.add(secret)
		}
		return () => {
			Logger.secrets.delete(secret)
		}
	}

	static clearSecrets(): void {
		Logger.secrets.clear()
	}

	static subscribe(subscriber: LogSubscriber): () => void {
		Logger.subscribers.add(subscriber)
		return () => {
			Logger.subscribers.delete(subscriber)
		}
	}

	static clearSubscribers(): void {
		Logger.subscribers.clear()
	}

	static dispose(): void {
		Logger.clearSubscribers()
		Logger.clearSecrets()
	}

	static error(message: string, ...args: unknown[]): void {
		Logger.emit("ERROR", message, args)
	}

	static warn(message: string, ...args: unknown[]): void {
		Logger.emit("WARN", message, args)
	}

	static info(message: string, ...args: unknown[]): void {
		Logger.emit("INFO", message, args)
	}

	static log(message: string, ...args: unknown[]): void {
		Logger.emit("LOG", message, args)
	}

	static debug(message: string, ...args: unknown[]): void {
		Logger.emit("DEBUG", message, args)
	}

	static trace(message: string, ...args: unknown[]): void {
		Logger.emit("TRACE", message, args)
	}

	private static emit(level: LogLevel, message: string, args: unknown[]): void {
		if (Logger.subscribers.size === 0) {
			return
		}

		let formatted = `[${level}] ${message}`
		if ((Logger.verbose || level === "ERROR" || level === "WARN") && args.length > 0) {
			formatted += ` ${args.map(safeStringify).join(" ")}`
		}

		const safeOutput = redactSensitiveText(formatted, Logger.secrets)
		for (const subscriber of Logger.subscribers) {
			try {
				subscriber(safeOutput, level)
			} catch {
				// Never let a failing log sink break application flow.
			}
		}
	}
}

const domainLoggerAdapter: ILogger = {
	error: (message, ...args) => Logger.error(message, ...args),
	warn: (message, ...args) => Logger.warn(message, ...args),
	info: (message, ...args) => Logger.info(message, ...args),
	log: (message, ...args) => Logger.log(message, ...args),
	debug: (message, ...args) => Logger.debug(message, ...args),
	trace: (message, ...args) => Logger.trace(message, ...args),
	registerSecret: (secret) => Logger.registerSecret(secret),
}

registerDomainLogger(domainLoggerAdapter)
