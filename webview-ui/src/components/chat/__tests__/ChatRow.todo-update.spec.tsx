import React from "react"

import { render, screen } from "@/utils/test-utils"
import { ChatRowContent } from "../ChatRow"

const clineMessages = [
	{
		type: "ask",
		ask: "tool",
		ts: 1,
		text: JSON.stringify({
			tool: "updateTodoList",
			todos: [{ id: "todo-1", content: "Write the focused test", status: "pending" }],
		}),
	},
	{
		type: "ask",
		ask: "tool",
		ts: 2,
		text: JSON.stringify({ tool: "updateTodo", id: "todo-1", status: "completed" }),
	},
	{
		type: "ask",
		ask: "tool",
		ts: 3,
		text: JSON.stringify({
			tool: "updateTodoList",
			todos: [{ id: "todo-2", content: "Plan the follow-up", status: "pending" }],
		}),
	},
]

vi.mock("react-i18next", () => ({
	useTranslation: () => ({
		t: (key: string) => {
			const translations: Record<string, string> = {
				"chat:todo.updated": "A to-do has been updated",
			}
			return translations[key] ?? key
		},
		i18n: {
			exists: () => false,
		},
	}),
	Trans: ({ children, i18nKey }: { children?: React.ReactNode; i18nKey: string }) => <>{children || i18nKey}</>,
	initReactI18next: { type: "3rdParty", init: () => {} },
}))

vi.mock("@src/context/ExtensionStateContext", () => ({
	useExtensionState: () => ({
		mcpServers: [],
		alwaysAllowMcp: false,
		currentCheckpoint: undefined,
		mode: "code",
		apiConfiguration: {},
		clineMessages,
		currentTaskItem: undefined,
	}),
}))

vi.mock("@src/components/ui/hooks/useSelectedModel", () => ({
	useSelectedModel: () => ({ info: undefined }),
}))

describe("ChatRow - updateTodo tool", () => {
	it("renders an explicit task update title after a real updateTodoList ask message", () => {
		render(
			<ChatRowContent
				message={clineMessages[1] as any}
				isExpanded={false}
				isLast={false}
				isStreaming={false}
				onToggleExpand={() => {}}
				onSuggestionClick={() => {}}
				onBatchFileResponse={() => {}}
				onFollowUpUnmount={() => {}}
				isFollowUpAnswered={false}
			/>,
		)

		expect(screen.getByText("A to-do has been updated")).toBeInTheDocument()
		expect(screen.getByText("Write the focused test")).toBeInTheDocument()
	})

	it("renders a second updateTodoList message even when all new todos are pending", () => {
		render(
			<ChatRowContent
				message={clineMessages[2] as any}
				isExpanded={false}
				isLast={false}
				isStreaming={false}
				onToggleExpand={() => {}}
				onSuggestionClick={() => {}}
				onBatchFileResponse={() => {}}
				onFollowUpUnmount={() => {}}
				isFollowUpAnswered={false}
			/>,
		)

		expect(screen.getByText("todo.updatedList")).toBeInTheDocument()
		expect(screen.getByText("Plan the follow-up")).toBeInTheDocument()
	})
})
