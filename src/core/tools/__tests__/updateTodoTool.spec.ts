import { describe, it, expect, vi, beforeEach } from "vitest"
import { UpdateTodoTool, updateTodoStatusForTask } from "../UpdateTodoTool"
import { TodoItem, TodoStatus } from "@roo-code/types"

// Mock formatResponse
vi.mock("../../prompts/responses", () => ({
	formatResponse: {
		toolResult: (msg: string) => msg,
		toolError: (msg: string) => `Error: ${msg}`,
	},
}))

function createMockTask(todoList?: TodoItem[]) {
	return {
		todoList: todoList ? [...todoList] : undefined,
	} as any
}

function createCallbacks() {
	return {
		pushToolResult: vi.fn(),
		handleError: vi.fn(),
		askApproval: vi.fn().mockResolvedValue(true),
	}
}

describe("UpdateTodoTool", () => {
	let tool: UpdateTodoTool

	beforeEach(() => {
		tool = new UpdateTodoTool()
		vi.clearAllMocks()
	})

	it("should have the correct tool name", () => {
		expect(tool.name).toBe("update_todo")
	})

	it("should update a todo item from pending to in_progress", async () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "pending" as TodoStatus }]
		const task = createMockTask(items)
		const callbacks = createCallbacks()

		await tool.execute({ id: "t1", status: "in_progress" }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Todo updated"))
		expect(task.todoList[0].status).toBe("in_progress")
	})

	it("should update a todo item from in_progress to completed", async () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "in_progress" as TodoStatus }]
		const task = createMockTask(items)
		const callbacks = createCallbacks()

		await tool.execute({ id: "t1", status: "completed" }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Todo updated"))
		expect(task.todoList[0].status).toBe("completed")
	})

	it("should complete the current todo and start the next todo atomically", async () => {
		const items: TodoItem[] = [
			{ id: "t1", content: "Step A", status: "in_progress" as TodoStatus },
			{ id: "t2", content: "Step B", status: "pending" as TodoStatus },
		]
		const task = createMockTask(items)
		const callbacks = createCallbacks()

		await tool.execute({ id: "t1", status: "completed", start_next_id: "t2" }, task, callbacks)

		expect(callbacks.askApproval).toHaveBeenCalledWith(
			"tool",
			JSON.stringify({
				tool: "updateTodo",
				id: "t1",
				status: "completed",
				start_next_id: "t2",
				updates: [
					{ id: "t1", status: "completed" },
					{ id: "t2", status: "in_progress" },
				],
			}),
		)
		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Todos updated"))
		expect(task.todoList).toEqual([
			{ id: "t1", content: "Step A", status: "completed" },
			{ id: "t2", content: "Step B", status: "in_progress" },
		])
	})

	it("should not update when user declines approval", async () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "pending" as TodoStatus }]
		const task = createMockTask(items)
		const callbacks = createCallbacks()
		vi.mocked(callbacks.askApproval).mockResolvedValueOnce(false)

		await tool.execute({ id: "t1", status: "in_progress" }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith("User declined to update the todo.")
		expect(task.todoList[0].status).toBe("pending")
	})

	it("should return error for invalid transition (completed to in_progress)", async () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "completed" as TodoStatus }]
		const task = createMockTask(items)
		const callbacks = createCallbacks()

		await tool.execute({ id: "t1", status: "in_progress" }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Error:"))
		// Status should remain unchanged
		expect(task.todoList[0].status).toBe("completed")
	})

	it("should return error for invalid transition (pending to completed)", async () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "pending" as TodoStatus }]
		const task = createMockTask(items)
		const callbacks = createCallbacks()

		await tool.execute({ id: "t1", status: "completed" }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Error:"))
		expect(task.todoList[0].status).toBe("pending")
	})

	it("should return error for unknown id", async () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "pending" as TodoStatus }]
		const task = createMockTask(items)
		const callbacks = createCallbacks()

		await tool.execute({ id: "nonexistent", status: "in_progress" }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Error:"))
	})

	it("should return error when no todo list exists", async () => {
		const task = createMockTask(undefined)
		const callbacks = createCallbacks()

		await tool.execute({ id: "t1", status: "in_progress" }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Error:"))
	})

	it("should return error for invalid status value", async () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "pending" as TodoStatus }]
		const task = createMockTask(items)
		const callbacks = createCallbacks()

		await tool.execute({ id: "t1", status: "invalid_status" as any }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Error:"))
	})

	it("should reject start_next_id when the current todo is not being completed", async () => {
		const items: TodoItem[] = [
			{ id: "t1", content: "Step A", status: "pending" as TodoStatus },
			{ id: "t2", content: "Step B", status: "pending" as TodoStatus },
		]
		const task = createMockTask(items)
		const callbacks = createCallbacks()

		await tool.execute({ id: "t1", status: "in_progress", start_next_id: "t2" }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Error:"))
		expect(callbacks.askApproval).not.toHaveBeenCalled()
		expect(task.todoList).toEqual(items)
	})

	it("should not update any todo when starting the next todo would be invalid", async () => {
		const items: TodoItem[] = [
			{ id: "t1", content: "Step A", status: "in_progress" as TodoStatus },
			{ id: "t2", content: "Step B", status: "completed" as TodoStatus },
		]
		const task = createMockTask(items)
		const callbacks = createCallbacks()

		await tool.execute({ id: "t1", status: "completed", start_next_id: "t2" }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Error:"))
		expect(task.todoList).toEqual(items)
	})

	it("should be idempotent for same status", async () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "in_progress" as TodoStatus }]
		const task = createMockTask(items)
		const callbacks = createCallbacks()

		await tool.execute({ id: "t1", status: "in_progress" }, task, callbacks)

		expect(callbacks.pushToolResult).toHaveBeenCalledWith(expect.stringContaining("Todo updated"))
		expect(task.todoList[0].status).toBe("in_progress")
	})
})

describe("updateTodoStatusForTask", () => {
	it("should return error when todo list is undefined", () => {
		const task = createMockTask(undefined)
		const result = updateTodoStatusForTask(task, "t1", "in_progress")
		expect(result.success).toBe(false)
		expect(result.error).toContain("No todo list exists")
	})

	it("should return error when id is not found", () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "pending" as TodoStatus }]
		const task = createMockTask(items)
		const result = updateTodoStatusForTask(task, "t99", "in_progress")
		expect(result.success).toBe(false)
		expect(result.error).toContain("not found")
	})

	it("should return error for invalid transition and list allowed ones", () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "completed" as TodoStatus }]
		const task = createMockTask(items)
		const result = updateTodoStatusForTask(task, "t1", "in_progress")
		expect(result.success).toBe(false)
		expect(result.error).toContain("Invalid transition")
		expect(result.error).toContain("completed")
	})

	it("should succeed for pending to in_progress", () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "pending" as TodoStatus }]
		const task = createMockTask(items)
		const result = updateTodoStatusForTask(task, "t1", "in_progress")
		expect(result.success).toBe(true)
		expect(result.item?.status).toBe("in_progress")
	})

	it("should succeed for in_progress to completed", () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "in_progress" as TodoStatus }]
		const task = createMockTask(items)
		const result = updateTodoStatusForTask(task, "t1", "completed")
		expect(result.success).toBe(true)
		expect(result.item?.status).toBe("completed")
	})

	it("should complete current todo and start next todo atomically", () => {
		const items: TodoItem[] = [
			{ id: "t1", content: "Step A", status: "in_progress" as TodoStatus },
			{ id: "t2", content: "Step B", status: "pending" as TodoStatus },
		]
		const task = createMockTask(items)
		const result = updateTodoStatusForTask(task, "t1", "completed", "t2")
		expect(result.success).toBe(true)
		expect(result.items).toEqual([
			{ id: "t1", content: "Step A", status: "completed" },
			{ id: "t2", content: "Step B", status: "in_progress" },
		])
		expect(task.todoList).toEqual(result.items)
	})

	it("should roll back all changes when the next todo transition is invalid", () => {
		const items: TodoItem[] = [
			{ id: "t1", content: "Step A", status: "in_progress" as TodoStatus },
			{ id: "t2", content: "Step B", status: "completed" as TodoStatus },
		]
		const task = createMockTask(items)
		const result = updateTodoStatusForTask(task, "t1", "completed", "t2")
		expect(result.success).toBe(false)
		expect(result.error).toContain("Invalid transition")
		expect(task.todoList).toEqual(items)
	})

	it("should be idempotent for same status", () => {
		const items: TodoItem[] = [{ id: "t1", content: "Step A", status: "in_progress" as TodoStatus }]
		const task = createMockTask(items)
		const result = updateTodoStatusForTask(task, "t1", "in_progress")
		expect(result.success).toBe(true)
		expect(result.item?.status).toBe("in_progress")
	})
})
