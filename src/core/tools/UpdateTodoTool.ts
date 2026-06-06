import { TodoStatus } from "@roo-code/types"
import { Task } from "../task/Task"
import { formatResponse } from "../prompts/responses"
import { BaseTool, ToolCallbacks } from "./BaseTool"

interface UpdateTodoParams {
	id: string
	status: "in_progress" | "completed"
	start_next_id?: string | null
}

/**
 * Result of updating a todo status.
 */
interface UpdateResult {
	success: boolean
	error?: string
	item?: { id: string; content: string; status: TodoStatus }
	items?: Array<{ id: string; content: string; status: TodoStatus }>
}

export class UpdateTodoTool extends BaseTool<"update_todo"> {
	readonly name = "update_todo" as const

	async execute(params: UpdateTodoParams, task: Task, callbacks: ToolCallbacks): Promise<void> {
		const { pushToolResult, handleError, askApproval } = callbacks

		try {
			const { id, status, start_next_id } = params

			if (!id || typeof id !== "string") {
				pushToolResult(formatResponse.toolError("id parameter is required and must be a string"))
				return
			}

			if (!status || !["in_progress", "completed"].includes(status)) {
				pushToolResult(
					formatResponse.toolError(
						`status parameter must be one of: "in_progress", "completed". Received: "${status}"`,
					),
				)
				return
			}

			if (start_next_id !== undefined && start_next_id !== null && typeof start_next_id !== "string") {
				pushToolResult(
					formatResponse.toolError("start_next_id parameter must be a string or null when provided"),
				)
				return
			}

			if (start_next_id && status !== "completed") {
				pushToolResult(formatResponse.toolError('start_next_id can only be used when status is "completed"'))
				return
			}

			// Send approval message so the webview can render status changes
			const updates: Array<{ id: string; status: "in_progress" | "completed" }> = [{ id, status }]
			if (start_next_id) {
				updates.push({ id: start_next_id, status: "in_progress" })
			}

			const approvalMsg = JSON.stringify({
				tool: "updateTodo",
				id,
				status,
				...(start_next_id ? { start_next_id, updates } : {}),
			})

			const didApprove = await askApproval("tool", approvalMsg)
			if (!didApprove) {
				pushToolResult("User declined to update the todo.")
				return
			}

			const result = updateTodoStatusForTask(task, id, status as TodoStatus, start_next_id ?? undefined)

			if (!result.success) {
				pushToolResult(formatResponse.toolError(result.error || "Unknown error updating todo"))
				return
			}

			const updatedItems = result.items ?? (result.item ? [result.item] : [])
			pushToolResult(
				formatResponse.toolResult(
					updatedItems.length > 1
						? `Todos updated: ${JSON.stringify(updatedItems)}`
						: `Todo updated: ${JSON.stringify(updatedItems[0])}`,
				),
			)
		} catch (error) {
			await handleError("update todo", error as Error)
		}
	}
}

/**
 * Update the status of a single todo item with explicit error reporting.
 *
 * Valid transitions:
 *   pending to in_progress
 *   in_progress to completed
 *
 * Final state (no transitions out):
 *   completed
 *
 * Idempotent: setting the same status returns success without change.
 *
 * @returns UpdateResult with success flag and optional error message or updated item
 */
export function updateTodoStatusForTask(
	cline: Task,
	id: string,
	nextStatus: TodoStatus,
	startNextId?: string,
): UpdateResult {
	if (!cline.todoList) {
		return { success: false, error: "No todo list exists. Call update_todo_list first." }
	}

	if (startNextId && nextStatus !== "completed") {
		return { success: false, error: 'start_next_id can only be used when status is "completed".' }
	}

	const idx = cline.todoList.findIndex((t) => t.id === id)
	if (idx === -1) {
		return { success: false, error: `Todo with id "${id}" not found in the list.` }
	}

	const updatesToValidate: Array<{ idx: number; nextStatus: TodoStatus }> = [{ idx, nextStatus }]

	if (startNextId) {
		if (startNextId === id) {
			return { success: false, error: "start_next_id must reference a different todo." }
		}

		const nextIdx = cline.todoList.findIndex((t) => t.id === startNextId)
		if (nextIdx === -1) {
			return { success: false, error: `Todo with start_next_id "${startNextId}" not found in the list.` }
		}

		updatesToValidate.push({ idx: nextIdx, nextStatus: "in_progress" })
	}

	for (const update of updatesToValidate) {
		const validationError = getTransitionError(cline.todoList[update.idx].status, update.nextStatus)
		if (validationError) {
			return { success: false, error: validationError }
		}
	}

	const updatedItems: Array<{ id: string; content: string; status: TodoStatus }> = []
	for (const update of updatesToValidate) {
		const current = cline.todoList[update.idx]
		cline.todoList[update.idx] = { ...current, status: update.nextStatus }
		updatedItems.push({ ...cline.todoList[update.idx] })
	}

	return { success: true, item: updatedItems[0], items: updatedItems }
}

function getTransitionError(currentStatus: TodoStatus, nextStatus: TodoStatus): string | undefined {
	// Idempotent: same status
	if (currentStatus === nextStatus) {
		return undefined
	}

	// Valid transitions
	const validTransitions: Record<TodoStatus, TodoStatus[]> = {
		pending: ["in_progress"],
		in_progress: ["completed"],
		completed: [], // final state
	}

	const allowed = validTransitions[currentStatus]
	if (!allowed || !allowed.includes(nextStatus)) {
		const allowedStr = allowed && allowed.length > 0 ? allowed.map((s) => `"${s}"`).join(", ") : "none"
		return `Invalid transition: cannot go from "${currentStatus}" to "${nextStatus}". Allowed transitions from "${currentStatus}": ${allowedStr}.`
	}

	return undefined
}

export const updateTodoTool = new UpdateTodoTool()
