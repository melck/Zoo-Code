import { ClineMessage, TodoItem, todoStatusSchema } from "@roo-code/types"

export function getLatestTodo(clineMessages: ClineMessage[]) {
	let todos: TodoItem[] = []

	for (const msg of clineMessages) {
		if (msg.type === "ask" && msg.ask !== "tool") continue
		if (msg.type === "say" && msg.say !== "user_edit_todos") continue

		try {
			const tool = JSON.parse(msg.text ?? "{}")
			const toolName = msg.say === "user_edit_todos" ? "user_edit_todos" : tool.tool

			// Full list replacement (update_todo_list or historical user edits)
			if ((toolName === "updateTodoList" || toolName === "user_edit_todos") && Array.isArray(tool.todos)) {
				todos = normalizeTodos(tool.todos)
				continue
			}

			// Single-item status update, optionally with a next todo start (update_todo)
			if (
				toolName === "updateTodo" &&
				typeof tool.id === "string" &&
				todoStatusSchema.safeParse(tool.status).success
			) {
				todos = todos.map((t) => (t.id === tool.id ? { ...t, status: tool.status } : t))

				if (typeof tool.start_next_id === "string") {
					todos = todos.map((t) => (t.id === tool.start_next_id ? { ...t, status: "in_progress" } : t))
				}
			}
		} catch {
			// Skip unparseable messages
		}
	}

	return todos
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
