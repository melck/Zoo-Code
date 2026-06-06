import { describe, expect, it } from "vitest"
import type { ClineMessage, TodoItem } from "@roo-code/types"

import { applyTodoTool, getPreviousTodos, reconstructTodoState } from "../todo-state"

const askTool = (ts: number, tool: Record<string, unknown>): ClineMessage => ({
	ts,
	type: "ask",
	ask: "tool",
	text: JSON.stringify(tool),
})

const userEdit = (ts: number, todos: TodoItem[]): ClineMessage => ({
	ts,
	type: "say",
	say: "user_edit_todos",
	text: JSON.stringify({ todos }),
})

describe("todo-state", () => {
	it("reconstructs previous todos before the current message using atomic mutations", () => {
		const messages: ClineMessage[] = [
			askTool(1, { tool: "updateTodoList", todos: [{ id: "t0", content: "A", status: "pending" }] }),
			askTool(2, { tool: "updateTodo", id: "t0", status: "in_progress" }),
			askTool(3, { tool: "updateTodo", id: "t0", status: "completed" }),
		]

		expect(getPreviousTodos(messages, 3)).toEqual([{ id: "t0", content: "A", status: "in_progress" }])
		expect(
			applyTodoTool(getPreviousTodos(messages, 3), { tool: "updateTodo", id: "t0", status: "completed" }),
		).toEqual([{ id: "t0", content: "A", status: "completed" }])
	})

	it("supports full-list replacements and historical user edits", () => {
		const editedTodos: TodoItem[] = [{ id: "t1", content: "Edited", status: "completed" }]

		expect(
			reconstructTodoState([
				askTool(1, { tool: "updateTodoList", todos: [{ id: "t0", content: "A", status: "pending" }] }),
				userEdit(2, editedTodos),
				askTool(3, { tool: "updateTodoList", todos: [{ id: "t2", content: "B", status: "in_progress" }] }),
			]),
		).toEqual([{ id: "t2", content: "B", status: "in_progress" }])
	})

	it("reconstructs state from the real updateTodoList ask message before the first atomic update", () => {
		const messages: ClineMessage[] = [
			askTool(1, {
				tool: "updateTodoList",
				todos: [{ id: "t0", content: "Write the focused test", status: "pending" }],
			}),
			askTool(2, { tool: "updateTodo", id: "t0", status: "completed" }),
		]

		expect(getPreviousTodos(messages, 2)).toEqual([
			{ id: "t0", content: "Write the focused test", status: "pending" },
		])
		expect(
			applyTodoTool(getPreviousTodos(messages, 2), { tool: "updateTodo", id: "t0", status: "completed" }),
		).toEqual([{ id: "t0", content: "Write the focused test", status: "completed" }])
	})

	it("applies updateTodo with start_next_id as one atomic UI state change", () => {
		const previousTodos: TodoItem[] = [
			{ id: "t0", content: "A", status: "in_progress" },
			{ id: "t1", content: "B", status: "pending" },
		]

		expect(
			applyTodoTool(previousTodos, {
				tool: "updateTodo",
				id: "t0",
				status: "completed",
				start_next_id: "t1",
			}),
		).toEqual([
			{ id: "t0", content: "A", status: "completed" },
			{ id: "t1", content: "B", status: "in_progress" },
		])
	})
})
