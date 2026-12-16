import { ApiProvider } from "@shared/proto/dietcode/models";
const SECRET_KEY_PROVIDER_PAIRS = [
    ["apiKey", "anthropic"],
    ["dietcodeApiKey", "dietcode"],
    ["openRouterApiKey", "openrouter"],
    ["awsAccessKey", "bedrock"],
    ["awsSecretKey", "bedrock"],
    ["awsSessionToken", "bedrock"],
    ["awsBedrockApiKey", "bedrock"],
    ["openAiApiKey", "openai"],
    ["geminiApiKey", "gemini"],
    ["openAiNativeApiKey", "openai"],
    ["ollamaApiKey", "ollama"],
    ["deepSeekApiKey", "deepseek"],
    ["requestyApiKey", "requesty"],
    ["togetherApiKey", "together"],
    ["fireworksApiKey", "fireworks"],
    ["qwenApiKey", "qwen"],
    ["doubaoApiKey", "doubao"],
    ["mistralApiKey", "mistral"],
    ["liteLlmApiKey", "litellm"],
    ["asksageApiKey", "asksage"],
    ["xaiApiKey", "xai"],
    ["moonshotApiKey", "moonshot"],
    ["zaiApiKey", "zai"],
    ["huggingFaceApiKey", "huggingface"],
    ["nebiusApiKey", "nebius"],
    ["sambanovaApiKey", "sambanova"],
    ["cerebrasApiKey", "cerebras"],
    ["sapAiCoreClientId", "sapaicore"],
    ["sapAiCoreClientSecret", "sapaicore"],
    ["groqApiKey", "groq"],
    ["huaweiCloudMaasApiKey", "huawei-cloud-maas"],
    ["basetenApiKey", "baseten"],
    ["vercelAiGatewayApiKey", "vercel-ai-gateway"],
    ["difyApiKey", "dify"],
    ["minimaxApiKey", "minimax"],
    ["hicapApiKey", "hicap"],
    ["aihubmixApiKey", "aihubmix"],
    ["nousResearchApiKey", "nous-research"],
    ["remoteLiteLlmApiKey", "litellm"],
    ["ocaApiKey", "oca"],
    ["ocaRefreshToken", "oca"],
    ["cloudflareApiToken", "cloudflare"],
    ["vertexApiKey", "vertex"],
    ["clineApiKey", "cline-pass"],
];
export const SECRET_KEY_TO_RUNTIME_PROVIDER = Object.fromEntries(SECRET_KEY_PROVIDER_PAIRS);
export const SECRET_FIELD_KEYS = new Set([
    ...Object.keys(SECRET_KEY_TO_RUNTIME_PROVIDER),
    "dietcodeAccountId",
    "authNonce",
    "mcpOAuthSecrets",
    "openAiCodexOauthCredentials",
    "opencodeOauthCredentials",
]);
export const PROTO_PROVIDER_TO_RUNTIME_ID = {
    [ApiProvider.ANTHROPIC]: "anthropic",
    [ApiProvider.OPENROUTER]: "openrouter",
    [ApiProvider.BEDROCK]: "bedrock",
    [ApiProvider.VERTEX]: "vertex",
    [ApiProvider.OPENAI]: "openai",
    [ApiProvider.OLLAMA]: "ollama",
    [ApiProvider.LMSTUDIO]: "lmstudio",
    [ApiProvider.GEMINI]: "gemini",
    [ApiProvider.OPENAI_NATIVE]: "openai",
    [ApiProvider.REQUESTY]: "requesty",
    [ApiProvider.TOGETHER]: "together",
    [ApiProvider.DEEPSEEK]: "deepseek",
    [ApiProvider.QWEN]: "qwen",
    [ApiProvider.DOUBAO]: "doubao",
    [ApiProvider.MISTRAL]: "mistral",
    [ApiProvider.VSCODE_LM]: "vscode-lm",
    [ApiProvider.DIETCODE]: "dietcode",
    [ApiProvider.LITELLM]: "litellm",
    [ApiProvider.NEBIUS]: "nebius",
    [ApiProvider.FIREWORKS]: "fireworks",
    [ApiProvider.ASKSAGE]: "asksage",
    [ApiProvider.XAI]: "xai",
    [ApiProvider.SAMBANOVA]: "sambanova",
    [ApiProvider.CEREBRAS]: "cerebras",
    [ApiProvider.GROQ]: "groq",
    [ApiProvider.SAPAICORE]: "sapaicore",
    [ApiProvider.CLAUDE_CODE]: "claude-subscription-directsdk-experimental",
    [ApiProvider.MOONSHOT]: "moonshot",
    [ApiProvider.HUGGINGFACE]: "huggingface",
    [ApiProvider.HUAWEI_CLOUD_MAAS]: "huawei-cloud-maas",
    [ApiProvider.BASETEN]: "baseten",
    [ApiProvider.ZAI]: "zai",
    [ApiProvider.VERCEL_AI_GATEWAY]: "vercel-ai-gateway",
    [ApiProvider.QWEN_CODE]: "qwen-code",
    [ApiProvider.DIFY]: "dify",
    [ApiProvider.OCA]: "oca",
    [ApiProvider.MINIMAX]: "minimax",
    [ApiProvider.HICAP]: "hicap",
    [ApiProvider.AIHUBMIX]: "aihubmix",
    [ApiProvider.NOUSRESEARCH]: "nous-research",
    [ApiProvider.OPENAI_CODEX]: "openai-codex",
    [ApiProvider.CLOUDFLARE]: "cloudflare",
    [ApiProvider.GOOGLE_PERSONAL]: "gemini",
    [ApiProvider.CLAUDE_SUBSCRIPTION_DIRECTSDK]: "claude-subscription-directsdk-experimental",
    [ApiProvider.CLINE_PASS]: "cline-pass",
    [ApiProvider.OPENCODE]: "opencode",
};
const PROTO_PROVIDER_TO_WEBVIEW_ID = {
    [ApiProvider.ANTHROPIC]: "anthropic",
    [ApiProvider.OPENROUTER]: "openrouter",
    [ApiProvider.BEDROCK]: "bedrock",
    [ApiProvider.VERTEX]: "vertex",
    [ApiProvider.OPENAI]: "openai",
    [ApiProvider.OLLAMA]: "ollama",
    [ApiProvider.LMSTUDIO]: "lmstudio",
    [ApiProvider.GEMINI]: "gemini",
    [ApiProvider.OPENAI_NATIVE]: "openai-native",
    [ApiProvider.REQUESTY]: "requesty",
    [ApiProvider.TOGETHER]: "together",
    [ApiProvider.DEEPSEEK]: "deepseek",
    [ApiProvider.QWEN]: "qwen",
    [ApiProvider.DOUBAO]: "doubao",
    [ApiProvider.MISTRAL]: "mistral",
    [ApiProvider.VSCODE_LM]: "vscode-lm",
    [ApiProvider.DIETCODE]: "dietcode",
    [ApiProvider.LITELLM]: "litellm",
    [ApiProvider.NEBIUS]: "nebius",
    [ApiProvider.FIREWORKS]: "fireworks",
    [ApiProvider.ASKSAGE]: "asksage",
    [ApiProvider.XAI]: "xai",
    [ApiProvider.SAMBANOVA]: "sambanova",
    [ApiProvider.CEREBRAS]: "cerebras",
    [ApiProvider.GROQ]: "groq",
    [ApiProvider.SAPAICORE]: "sapaicore",
    [ApiProvider.CLAUDE_CODE]: "claude-subscription-directsdk-experimental",
    [ApiProvider.MOONSHOT]: "moonshot",
    [ApiProvider.HUGGINGFACE]: "huggingface",
    [ApiProvider.HUAWEI_CLOUD_MAAS]: "huawei-cloud-maas",
    [ApiProvider.BASETEN]: "baseten",
    [ApiProvider.ZAI]: "zai",
    [ApiProvider.VERCEL_AI_GATEWAY]: "vercel-ai-gateway",
    [ApiProvider.QWEN_CODE]: "qwen-code",
    [ApiProvider.DIFY]: "dify",
    [ApiProvider.OCA]: "oca",
    [ApiProvider.MINIMAX]: "minimax",
    [ApiProvider.HICAP]: "hicap",
    [ApiProvider.AIHUBMIX]: "aihubmix",
    [ApiProvider.NOUSRESEARCH]: "nousResearch",
    [ApiProvider.OPENAI_CODEX]: "openai-codex",
    [ApiProvider.CLOUDFLARE]: "cloudflare",
    [ApiProvider.GOOGLE_PERSONAL]: "gemini",
    [ApiProvider.CLAUDE_SUBSCRIPTION_DIRECTSDK]: "claude-subscription-directsdk-experimental",
    [ApiProvider.CLINE_PASS]: "cline-pass",
    [ApiProvider.OPENCODE]: "opencode",
};
export function normalizeWebviewProviderId(raw) {
    if (typeof raw === "number" && Number.isInteger(raw)) {
        return PROTO_PROVIDER_TO_WEBVIEW_ID[raw];
    }
    if (typeof raw === "string") {
        const trimmed = raw.trim();
        return trimmed || undefined;
    }
    return undefined;
}
export function resolveSelectedModelId(config, mode, webviewProvider) {
    const prefix = mode === "plan" ? "planMode" : "actMode";
    const prov = (webviewProvider ?? normalizeWebviewProviderId(config[`${prefix}ApiProvider`]) ?? "").toLowerCase();
    const pick = (key) => {
        const v = config[key];
        return typeof v === "string" && v.trim() ? v.trim() : undefined;
    };
    if (prov === "openrouter") {
        return pick(`${prefix}OpenRouterModelId`) ?? pick(`${prefix}ApiModelId`);
    }
    if (prov === "nousresearch" || prov === "nous-research") {
        return pick(`${prefix}NousResearchModelId`) ?? pick(`${prefix}ApiModelId`);
    }
    if (prov === "cline-pass") {
        return pick(`${prefix}ClinePassModelId`) ?? pick(`${prefix}ApiModelId`);
    }
    if (prov === "opencode") {
        return pick(`${prefix}OpencodeModelId`) ?? pick(`${prefix}ApiModelId`);
    }
    if (prov === "openai") {
        return pick(`${prefix}OpenAiModelId`) ?? pick(`${prefix}ApiModelId`);
    }
    if (prov === "ollama") {
        return pick(`${prefix}OllamaModelId`) ?? pick(`${prefix}ApiModelId`);
    }
    if (prov === "lmstudio") {
        return pick(`${prefix}LmStudioModelId`) ?? pick(`${prefix}ApiModelId`);
    }
    if (prov === "litellm") {
        return pick(`${prefix}LiteLlmModelId`) ?? pick(`${prefix}ApiModelId`);
    }
    return (pick(`${prefix}ApiModelId`) ??
        pick(`${prefix}OpenRouterModelId`) ??
        pick(`${prefix}NousResearchModelId`) ??
        pick(`${prefix}ClinePassModelId`) ??
        pick(`${prefix}OpencodeModelId`));
}
export function normalizeProviderId(raw) {
    if (typeof raw === "number" && Number.isInteger(raw)) {
        return PROTO_PROVIDER_TO_RUNTIME_ID[raw];
    }
    if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (!trimmed) {
            return undefined;
        }
        const lower = trimmed.toLowerCase();
        if (lower === "openai-native")
            return "openai";
        if (lower === "nousresearch")
            return "nous-research";
        if (lower === "claude-code")
            return "claude-subscription-directsdk-experimental";
        return lower;
    }
    return undefined;
}
export function resolveExecutionPosture(mode, yoloMode, editAutoApprove, explicitPosture) {
    if (explicitPosture === "ask" ||
        explicitPosture === "accept_edits" ||
        explicitPosture === "plan" ||
        explicitPosture === "auto_review" ||
        explicitPosture === "full_access") {
        return explicitPosture;
    }
    if (mode === "plan") {
        return "plan";
    }
    if (yoloMode) {
        return "full_access";
    }
    if (editAutoApprove) {
        return "accept_edits";
    }
    return "accept_edits";
}
export const DEFAULT_FALLBACK_MODELS = {
    "anthropic/claude-sonnet-4": {
        name: "Claude Sonnet 4",
        maxTokens: 16384,
        contextWindow: 200000,
        supportsImages: true,
        supportsPromptCache: true,
        supportsReasoning: true,
        inputPrice: 3,
        outputPrice: 15,
        tiers: [],
    },
    "openai/gpt-4.1": {
        name: "GPT-4.1",
        maxTokens: 32768,
        contextWindow: 1000000,
        supportsImages: true,
        supportsPromptCache: true,
        supportsReasoning: false,
        inputPrice: 2,
        outputPrice: 8,
        tiers: [],
    },
    "google/gemini-2.5-pro": {
        name: "Gemini 2.5 Pro",
        maxTokens: 65536,
        contextWindow: 1000000,
        supportsImages: true,
        supportsPromptCache: true,
        supportsReasoning: true,
        inputPrice: 1.25,
        outputPrice: 10,
        tiers: [],
    },
};
export function mapRuntimeCatalogToOpenRouterModels(catalog) {
    const models = { ...DEFAULT_FALLBACK_MODELS };
    if (!catalog?.providers) {
        return models;
    }
    for (const prov of catalog.providers) {
        for (const item of prov.models ?? []) {
            if (typeof item === "string") {
                const slug = item.trim();
                if (!slug)
                    continue;
                const key = slug.includes("/") ? slug : `${prov.id}/${slug}`;
                models[key] = {
                    name: slug,
                    maxTokens: 16384,
                    contextWindow: 128000,
                    supportsImages: true,
                    supportsPromptCache: false,
                    supportsReasoning: true,
                    tiers: [],
                };
            }
            else if (item && typeof item.id === "string" && item.id.trim()) {
                const slug = item.id.trim();
                const key = slug.includes("/") ? slug : `${prov.id}/${slug}`;
                models[key] = {
                    name: item.name ?? item.label ?? slug,
                    maxTokens: item.maxTokens ?? 16384,
                    contextWindow: item.contextWindow ?? 128000,
                    supportsImages: Boolean(item.supportsImages ?? true),
                    supportsPromptCache: false,
                    supportsReasoning: Boolean(item.supportsReasoning ?? true),
                    inputPrice: item.inputPrice,
                    outputPrice: item.outputPrice,
                    description: item.detail,
                    tiers: [],
                };
            }
        }
    }
    return models;
}
//# sourceMappingURL=providerMapping.js.map