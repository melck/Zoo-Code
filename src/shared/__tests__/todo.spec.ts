import { describe, expect, it } from "vitest"
import type { ClineMessage, TodoItem } from "@roo-code/types"

import { getLatestTodo } from "../todo"

const message = (ts: number, tool: Record<string, unknown>): ClineMessage => ({
	ts,
	type: "ask",
	ask: "tool",
	text: JSON.stringify(tool),
})

const userEditMessage = (ts: number, todos: TodoItem[]): ClineMessage => ({
	ts,
	type: "say",
	say: "user_edit_todos",
	text: JSON.stringify({ tool: "updateTodoList", todos }),
})

describe("getLatestTodo", () => {
	it("reconstructs todo state across atomic mutations", () => {
		const messages: ClineMessage[] = [
			message(1, {
				tool: "updateTodoList",
				todos: [
					{ id: "t0", content: "Design", status: "pending" },
					{ id: "t1", content: "Implement", status: "pending" },
				],
			}),
			message(2, { tool: "updateTodo", id: "t0", status: "in_progress" }),
			message(3, { tool: "updateTodo", id: "t0", status: "completed" }),
			message(4, {
				tool: "updateTodoList",
				todos: [
					{ id: "t0", content: "Design", status: "completed" },
					{ id: "t1", content: "Implement", status: "in_progress" },
				],
			}),
		]

		expect(getLatestTodo(messages)).toEqual([
			{ id: "t0", content: "Design", status: "completed" },
			{ id: "t1", content: "Implement", status: "in_progress" },
		])
	})

	it("reconstructs todo state from updateTodo with start_next_id", () => {
		const messages: ClineMessage[] = [
			message(1, {
				tool: "updateTodoList",
				todos: [
					{ id: "t0", content: "Design", status: "in_progress" },
					{ id: "t1", content: "Implement", status: "pending" },
				],
			}),
			message(2, { tool: "updateTodo", id: "t0", status: "completed", start_next_id: "t1" }),
		]

		expect(getLatestTodo(messages)).toEqual([
			{ id: "t0", content: "Design", status: "completed" },
			{ id: "t1", content: "Implement", status: "in_progress" },
		])
	})

	it("keeps compatibility with historical user_edit_todos messages", () => {
		const editedTodos: TodoItem[] = [{ id: "t0", content: "Edited", status: "completed" }]

		expect(
			getLatestTodo([
				message(1, { tool: "updateTodoList", todos: [{ id: "t0", content: "Original", status: "pending" }] }),
				userEditMessage(2, editedTodos),
			]),
		).toEqual(editedTodos)
	})

	it("ignores invalid todo snapshots and invalid status updates", () => {
		expect(
			getLatestTodo([
				message(1, { tool: "updateTodoList", todos: [{ id: "t0", content: "Valid", status: "pending" }] }),
				message(2, { tool: "updateTodo", id: "t0", status: "invalid" }),
				message(3, { tool: "updateTodoList", todos: [{ id: "bad", content: "Bad", status: "invalid" }] }),
			]),
		).toEqual([])
	})
})
