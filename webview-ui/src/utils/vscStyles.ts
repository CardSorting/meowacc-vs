/** [LAYER: UI] */
const VSC_INPUT_BACKGROUND = "--vscode-input-background"
const VSC_INPUT_FOREGROUND = "--vscode-input-foreground"
const VSC_SIDEBAR_BACKGROUND = "--vscode-sideBar-background"
const VSC_FOREGROUND = "--vscode-foreground"
const VSC_EDITOR_FOREGROUND = "--vscode-editor-foreground"
const VSC_FOREGROUND_MUTED = "--vscode-foreground-muted"
export const VSC_DESCRIPTION_FOREGROUND = "--vscode-descriptionForeground"
const VSC_INPUT_PLACEHOLDER_FOREGROUND = "--vscode-input-placeholderForeground"
const VSC_BUTTON_BACKGROUND = "--vscode-button-background"
const VSC_BUTTON_FOREGROUND = "--vscode-button-foreground"
const VSC_EDITOR_BACKGROUND = "--vscode-editor-background"
const VSC_LIST_SELECTION_BACKGROUND = "--vscode-list-activeSelectionBackground"
const VSC_FOCUS_BORDER = "--vscode-focus-border"
const VSC_LIST_ACTIVE_FOREGROUND = "--vscode-quickInputList-focusForeground"
const VSC_QUICK_INPUT_BACKGROUND = "--vscode-quickInput-background"
const VSC_INPUT_BORDER = "--vscode-input-border"
const VSC_INPUT_BORDER_FOCUS = "--vscode-focusBorder"
const VSC_BADGE_BACKGROUND = "--vscode-badge-background"
const VSC_BADGE_FOREGROUND = "--vscode-badge-foreground"
const VSC_SIDEBAR_BORDER = "--vscode-sideBar-border"
const VSC_DIFF_REMOVED_LINE_BACKGROUND = "--vscode-diffEditor-removedLineBackground"
const VSC_DIFF_INSERTED_LINE_BACKGROUND = "--vscode-diffEditor-insertedLineBackground"
const VSC_INACTIVE_SELECTION_BACKGROUND = "--vscode-editor-inactiveSelectionBackground"
const VSC_TITLEBAR_INACTIVE_FOREGROUND = "--vscode-titleBar-inactiveForeground"

export function getAsVar(varName: string): string {
	return `var(${varName})`
}
