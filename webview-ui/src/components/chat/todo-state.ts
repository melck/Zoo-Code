import type { ClineMessage, TodoItem } from "@roo-code/types"
import { todoStatusSchema } from "@roo-code/types"

export function getPreviousTodos(messages: ClineMessage[], currentMessageTs: number): TodoItem[] {
	return reconstructTodoState(messages.filter((msg) => msg.ts < currentMessageTs))
}

export function applyTodoTool(
	previousTodos: TodoItem[],
	tool: { tool?: string; todos?: unknown; id?: unknown; status?: unknown; start_next_id?: unknown },
) {
	if (tool.tool === "updateTodoList" && Array.isArray(tool.todos)) {
		return normalizeTodos(tool.todos)
	}

	if (tool.tool === "updateTodo" && typeof tool.id === "string" && todoStatusSchema.safeParse(tool.status).success) {
		let nextTodos = previousTodos.map((todo) =>
			todo.id === tool.id ? { ...todo, status: tool.status as TodoItem["status"] } : todo,
		)

		if (typeof tool.start_next_id === "string") {
			nextTodos = nextTodos.map((todo) =>
				todo.id === tool.start_next_id ? { ...todo, status: "in_progress" } : todo,
			)
		}

		return nextTodos
	}

	return previousTodos
}

export function reconstructTodoState(messages: ClineMessage[]): TodoItem[] {
	let todos: TodoItem[] = []

	for (const msg of messages) {
		if (msg.type === "ask" && msg.ask !== "tool") continue
		if (msg.type === "say" && msg.say !== "user_edit_todos" && msg.say !== "tool") continue

		try {
			const tool = parseTodoTool(msg.text)
			const toolName = msg.say === "user_edit_todos" ? "user_edit_todos" : tool.tool

			if ((toolName === "updateTodoList" || toolName === "user_edit_todos") && Array.isArray(tool.todos)) {
				todos = normalizeTodos(tool.todos)
				continue
			}

			todos = applyTodoTool(todos, { ...tool, tool: toolName })
		} catch {
			// Ignore malformed historical messages.
		}
	}

	return todos
}

function parseTodoTool(text?: string): {
	tool?: string
	todos?: unknown
	id?: unknown
	status?: unknown
	start_next_id?: unknown
} {
	const parsed = JSON.parse(text ?? "{}")
	if (parsed && typeof parsed === "object") return parsed

	if (typeof parsed !== "string") return {}

	const updatedTodos = parseResultTodos(parsed, "Todo list updated. New IDs:")
	if (updatedTodos) return { tool: "updateTodoList", todos: updatedTodos }

	return {}
}

function parseResultTodos(text: string, prefix: string): TodoItem[] | undefined {
	const prefixIndex = text.indexOf(prefix)
	if (prefixIndex === -1) return undefined

	const jsonStart = text.indexOf("[", prefixIndex + prefix.length)
	if (jsonStart === -1) return undefined

	try {
		const todos = JSON.parse(text.slice(jsonStart))
		return Array.isArray(todos) ? normalizeTodos(todos) : undefined
	} catch {
		return undefined
	}
}

function normalizeTodos(rawTodos: unknown[]): TodoItem[] {
	return rawTodos.flatMap((todo) => {
		if (!todo || typeof todo !== "object") return []

		const item = todo as Partial<TodoItem>
		const status = todoStatusSchema.safeParse(item.status)
		if (typeof item.id !== "string" || typeof item.content !== "string" || !status.success) return []

		return [{ id: item.id, content: item.content, status: status.data }]
	})
}
