import type OpenAI from "openai"

const UPDATE_TODO_DESCRIPTION = `Update the status of a single todo item by its ID. This is a lightweight atomic call — only the targeted item is updated, not the full list. Use this after update_todo_list to report progress step by step.

When finishing the current todo and starting the next one, prefer one atomic call with start_next_id instead of two separate tool calls. Example: { "id": "t1", "status": "completed", "start_next_id": "t2" } marks t1 completed and t2 in_progress in the same update.

 Status transitions:
 - pending → in_progress (start working on a step)
 - in_progress → completed (step finished successfully)

 Invalid transitions (will return an error):
 - completed → anything (a completed step is final)
 - pending → completed (must go through in_progress first)
 - start_next_id can only be used when status is completed, and the next todo must be pending

 The ID must match a value returned by update_todo_list (e.g., "t1", "t2").`

const ID_PARAMETER_DESCRIPTION = `The short ID of the todo item to update, as returned by update_todo_list (e.g., "t1", "t2", "t3")`

const STATUS_PARAMETER_DESCRIPTION = `The new status for the todo item. Must be one of: "in_progress", "completed"`

const START_NEXT_ID_PARAMETER_DESCRIPTION = `Optional ID of the next pending todo to start when the current todo is completed. Use null when not starting another todo. Only valid with status "completed".`

export default {
	type: "function",
	function: {
		name: "update_todo",
		description: UPDATE_TODO_DESCRIPTION,
		strict: true,
		parameters: {
			type: "object",
			properties: {
				id: {
					type: "string",
					description: ID_PARAMETER_DESCRIPTION,
				},
				status: {
					type: "string",
					enum: ["in_progress", "completed"],
					description: STATUS_PARAMETER_DESCRIPTION,
				},
				start_next_id: {
					type: ["string", "null"],
					description: START_NEXT_ID_PARAMETER_DESCRIPTION,
				},
			},
			required: ["id", "status", "start_next_id"],
			additionalProperties: false,
		},
	},
} satisfies OpenAI.Chat.ChatCompletionTool
