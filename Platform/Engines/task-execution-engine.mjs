const TERMINAL = new Set(['completed', 'failed', 'cancelled']);

export class TaskExecutionEngine {
  constructor({ tasks, agentRuns, handlers = {} }) {
    this.tasks = tasks;
    this.agentRuns = agentRuns;
    this.handlers = new Map(Object.entries(handlers));
  }

  register(taskType, handler) {
    if (typeof taskType !== 'string' || !/^[a-z][a-z0-9-]{1,63}$/.test(taskType)) throw new TypeError('Invalid task type');
    if (typeof handler !== 'function') throw new TypeError('Task handler must be a function');
    if (this.handlers.has(taskType)) throw new Error(`Handler already registered: ${taskType}`);
    this.handlers.set(taskType, handler);
  }

  async execute(taskId) {
    const task = this.tasks.getById(taskId);
    if (!task) throw Object.assign(new Error('Task not found'), { status: 404 });
    const handler = this.handlers.get(task.task_type);
    if (!handler) throw Object.assign(new Error(`No execution handler registered for task type: ${task.task_type}`), { status: 422 });

    // The repository performs a conditional status claim and AgentRun insert in one
    // SQLite transaction. Only one caller can move a pending task to running.
    const claim = this.tasks.claimForExecution({
      taskId,
      agentRuns: this.agentRuns,
      agentType: `task-handler:${task.task_type}`,
      input: JSON.parse(task.input_json)
    });
    if (!claim) throw Object.assign(new Error('Task is already claimed or is not pending'), { status: 409 });

    const { run, startedAt } = claim;
    try {
      const result = await handler({ task: { ...task, status: 'running', input: JSON.parse(task.input_json) } });
      this.tasks.updateStatus(taskId, 'completed', result);
      this.agentRuns.updateStatus(run.id, 'completed', result, startedAt, new Date().toISOString());
      return { taskId, runId: run.id, status: 'completed', result };
    } catch (error) {
      const failure = {
        message: typeof error?.message === 'string' ? error.message.slice(0, 1000) : 'Task execution failed',
        code: typeof error?.code === 'string' ? error.code.slice(0, 100) : 'TASK_EXECUTION_FAILED',
        ...(error?.details && typeof error.details === 'object' && !Array.isArray(error.details) ? { details: error.details } : {}),
      };
      this.tasks.updateStatus(taskId, 'failed', failure);
      this.agentRuns.updateStatus(run.id, 'failed', failure, startedAt, new Date().toISOString());
      return { taskId, runId: run.id, status: 'failed', error: failure };
    }
  }
}
