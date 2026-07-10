import { Hono } from 'hono';
import { context } from '@devvit/web/server';
import type {
  CastVoteRequest,
  CastVoteResponse,
  CentreInitResponse,
  ErrorResponse,
  SubmitSessionRequest,
  SubmitSessionResponse,
} from '../../shared/api';
import { castVote, getCentreState, submitSession } from '../core/centre';

export const api = new Hono();

api.get('/centre', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required but missing from context' },
      400
    );
  }

  try {
    const centre = await getCentreState(postId);
    return c.json<CentreInitResponse>({ type: 'centre', ...centre });
  } catch (error) {
    console.error(`Centre init error for post ${postId}:`, error);
    const message =
      error instanceof Error ? error.message : 'Unknown error during centre init';
    return c.json<ErrorResponse>({ status: 'error', message }, 400);
  }
});

api.post('/session', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required' },
      400
    );
  }

  try {
    const body = await c.req.json<SubmitSessionRequest>();
    const { report, centre } = await submitSession(postId, body);
    return c.json<SubmitSessionResponse>({ type: 'session', report, centre });
  } catch (error) {
    console.error(`Session submit error:`, error);
    const message =
      error instanceof Error ? error.message : 'Failed to submit session';
    return c.json<ErrorResponse>({ status: 'error', message }, 400);
  }
});

api.post('/vote', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId is required' },
      400
    );
  }

  try {
    const body = await c.req.json<CastVoteRequest>();
    const result = await castVote(postId, body.optionId);
    return c.json<CastVoteResponse>({
      type: 'vote',
      centre: result.centre,
      applied: result.applied,
      message: result.message,
    });
  } catch (error) {
    console.error(`Vote error:`, error);
    const message = error instanceof Error ? error.message : 'Failed to cast vote';
    return c.json<ErrorResponse>({ status: 'error', message }, 400);
  }
});
