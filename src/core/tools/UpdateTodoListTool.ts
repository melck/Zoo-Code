import { Task } from "../task/Task"
import { formatResponse } from "../prompts/responses"
import { BaseTool, ToolCallbacks } from "./BaseTool"
import type { ToolUse } from "../../shared/tools"
import crypto from "crypto"
import { TodoItem, TodoStatus, todoStatusSchema } from "@roo-code/types"
import { getLatestTodo } from "../../shared/todo"

interface TodoListItemInput {
	content: string
	status: "pending" | "in_progress" | "completed"
}

interface UpdateTodoListParams {
	todos: TodoListItemInput[]
	force?: boolean
}

export class UpdateTodoListTool extends BaseTool<"update_todo_list"> {
	readonly name = "update_todo_list" as const

	async execute(params: UpdateTodoListParams, task: Task, callbacks: ToolCallbacks): Promise<void> {
		const { pushToolResult, handleError, askApproval } = callbacks

		try {
			const todosRaw = params.todos
			const force = params.force === true

			if (!Array.isArray(todosRaw)) {
				pushToolResult(formatResponse.toolError("todos parameter must be an array"))
				return
			}

			if (hasIncompleteExistingTodoList(task) && !force) {
				pushToolResult(
					formatResponse.toolError(
						"A todo list already exists with incomplete tasks. Use update_todo for step-by-step progress updates, complete the existing tasks first, or retry update_todo_list with force: true to intentionally replace the unfinished list.",
					),
				)
				return
			}

			// Validate and normalize each item
			const normalizedTodos: TodoItem[] = todosRaw.map((t, i) => {
				if (!t || typeof t !== "object") {
					throw new Error(`Item ${i + 1} is not an object`)
				}
				if (!t.content || typeof t.content !== "string" || t.content.trim().length === 0) {
					throw new Error(`Item ${i + 1} is missing content`)
				}
				const status = validateStatus(t.status, i)
				return {
					id: `t${i + 1}`,
					content: t.content.trim(),
					status,
				}
			})

			if (normalizedTodos.length === 0) {
				pushToolResult(formatResponse.toolError("todos array must not be empty"))
				return
			}

			const approvalMsg = JSON.stringify({
				tool: "updateTodoList",
				todos: normalizedTodos,
				...(force ? { force } : {}),
			})

			const didApprove = await askApproval("tool", approvalMsg)
			if (!didApprove) {
				pushToolResult("User declined to update the todoList.")
				return
			}

			await setTodoListForTask(task, normalizedTodos)
			pushToolResult(
				formatResponse.toolResult("Todo list updated. New IDs:\n\n" + JSON.stringify(normalizedTodos)),
			)
		} catch (error) {
			await handleError("update todo list", error as Error)
		}
	}

	override async handlePartial(task: Task, block: ToolUse<"update_todo_list">): Promise<void> {
		const todosRaw = block.params.todos

		let todos: TodoItem[] = []
		if (Array.isArray(todosRaw)) {
			todos = todosRaw
				.filter((t: any) => t && typeof t.content === "string")
				.map((t: any, i: number) => ({
					id: `t${i + 1}`,
					content: t.content || "",
					status: todoStatusSchema.safeParse(t.status).success ? t.status : "pending",
				}))
		}

		const approvalMsg = JSON.stringify({
			tool: "updateTodoList",
			todos: todos,
			...(block.nativeArgs?.force === true ? { force: true } : {}),
		})
		await task.ask("tool", approvalMsg, block.partial).catch(() => {})
	}
}

function hasIncompleteExistingTodoList(cline: Task): boolean {
	return Array.isArray(cline.todoList) && cline.todoList.some((todo) => todo.status !== "completed")
}

export function addTodoToTask(cline: Task, content: string, status: TodoStatus = "pending", id?: string): TodoItem {
	const todo: TodoItem = {
		id: id ?? crypto.randomUUID(),
		content,
		status,
	}
	if (!cline.todoList) cline.todoList = []
	cline.todoList.push(todo)
	return todo
}

export function removeTodoFromTask(cline: Task, id: string): boolean {
	if (!cline.todoList) return false
	const idx = cline.todoList.findIndex((t) => t.id === id)
	if (idx === -1) return false
	cline.todoList.splice(idx, 1)
	return true
}

export function getTodoListForTask(cline: Task): TodoItem[] | undefined {
	return cline.todoList?.slice()
}

export async function setTodoListForTask(cline?: Task, todos?: TodoItem[]) {
	if (cline === undefined) return
	cline.todoList = Array.isArray(todos) ? todos : []
}

export function restoreTodoListForTask(cline: Task, todoList?: TodoItem[]) {
	if (todoList) {
		cline.todoList = Array.isArray(todoList) ? todoList : []
		return
	}
	cline.todoList = getLatestTodo(cline.clineMessages)
}

function validateStatus(status: string | undefined, index: number): TodoStatus {
	const result = todoStatusSchema.safeParse(status)
	if (result.success) return result.data

	throw new Error(
		`Item ${index + 1} has invalid status. Expected one of: "pending", "in_progress", "completed". Received: "${status}"`,
	)
}

// Markdown checklist parsing is kept for NewTaskTool's initial todo handoff only.
// update_todo_list accepts structured todos and validates statuses explicitly.
export function parseMarkdownChecklist(md: string): TodoItem[] {
	if (typeof md !== "string") return []
	const lines = md
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean)
	const todos: TodoItem[] = []
	for (const line of lines) {
		const match = line.match(/^(?:-\s*)?\[\s*([ xX\-~])\s*\]\s+(.+)$/)
		if (!match) continue
		let status: TodoStatus = "pending"
		if (match[1] === "x" || match[1] === "X") status = "completed"
		else if (match[1] === "-" || match[1] === "~") status = "in_progress"
		const id = crypto
			.createHash("md5")
			.update(match[2] + status)
			.digest("hex")
		todos.push({
			id,
			content: match[2],
			status,
		})
	}
	return todos
}

export const updateTodoListTool = new UpdateTodoListTool()
