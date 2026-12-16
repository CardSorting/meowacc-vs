// [LAYER: INFRASTRUCTURE]
import * as fs from "node:fs"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import * as esbuild from "esbuild"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const production = process.argv.includes("--production")
const watch = process.argv.includes("--watch")
const destDir = "dist"

/** @type {import("esbuild").Plugin} */
const aliasResolverPlugin = {
	name: "alias-resolver",
	setup(build) {
		const aliases = {
			"@plumbing": path.resolve(__dirname, "src/plumbing"),
			"@domain": path.resolve(__dirname, "src/domain"),
			"@infrastructure": path.resolve(__dirname, "src/infrastructure"),
			"@core": path.resolve(__dirname, "src/core"),
			"@ui": path.resolve(__dirname, "src/ui"),
			"@testing": path.resolve(__dirname, "src/testing"),
			"@generated": path.resolve(__dirname, "src/generated"),
			"@shared": path.resolve(__dirname, "src/shared"),
		}

		for (const [alias, aliasPath] of Object.entries(aliases)) {
			const aliasRegex = new RegExp(`^${alias}($|/.*)`)
			build.onResolve({ filter: aliasRegex }, (args) => {
				const resolved = args.path.replace(alias, aliasPath)

				if (fs.existsSync(resolved)) {
					const stat = fs.statSync(resolved)
					if (stat.isDirectory()) {
						for (const ext of [".ts", ".tsx", ".js", ".jsx"]) {
							const indexPath = path.join(resolved, `index${ext}`)
							if (fs.existsSync(indexPath)) {
								return { path: indexPath }
							}
						}
					} else {
						return { path: resolved }
					}
				}

				for (const ext of [".ts", ".tsx", ".js", ".jsx"]) {
					if (fs.existsSync(`${resolved}${ext}`)) {
						return { path: `${resolved}${ext}` }
					}
				}

				return { path: resolved }
			})
		}
	},
}

/** @type {import("esbuild").Plugin} */
const problemMatcherPlugin = {
	name: "esbuild-problem-matcher",
	setup(build) {
		build.onStart(() => {
			if (watch) {
				console.log("[watch] build started")
			}
		})
		build.onEnd((result) => {
			for (const { text, location } of result.errors) {
				console.error(`✘ [ERROR] ${text}`)
				if (location) {
					console.error(`    ${location.file}:${location.line}:${location.column}:`)
				}
			}
			if (watch) {
				console.log("[watch] build finished")
			}
		})
	},
}

/** @type {import("esbuild").BuildOptions} */
const extensionConfig = {
	entryPoints: ["src/extension.ts"],
	outfile: `${destDir}/extension.js`,
	bundle: true,
	minify: production,
	sourcemap: !production,
	sourcesContent: false,
	platform: "node",
	format: "cjs",
	external: ["vscode"],
	tsconfig: path.resolve(__dirname, "tsconfig.json"),
	define: {
		"process.env.IS_DEV": JSON.stringify(production ? "false" : process.env.IS_DEV ?? "false"),
	},
	plugins: [aliasResolverPlugin, problemMatcherPlugin],
}

async function main() {
	const ctx = await esbuild.context(extensionConfig)
	if (watch) {
		await ctx.watch()
	} else {
		await ctx.rebuild()
		await ctx.dispose()
		console.log(`Built ${extensionConfig.outfile} (${production ? "production" : "development"})`)
	}
}

main().catch((error) => {
	console.error(error)
	process.exit(1)
})
