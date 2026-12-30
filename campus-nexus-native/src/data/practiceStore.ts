import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { Answers, earned, mergeAnswers } from './practice';

export type PracticeStore = {
  load: () => Promise<Answers>;
  /** Saves these answers on top of what is already stored and returns everything. */
  save: (fresh: Answers) => Promise<Answers>;
};

async function serverProgress(userId: string): Promise<Record<string, any>> {
  const { data, error } = await supabase.from('user_progress').select('progress_data').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return (data?.progress_data as Record<string, any>) ?? {};
}

/** Used only until the database works out the points itself (the function below is not there yet). */
async function writeFromApp(userId: string, fresh: Answers): Promise<Answers> {
  const stored = await serverProgress(userId);
  const answers = mergeAnswers(stored.answers ?? {}, fresh);
  const review = Number(stored.examReviewState?.points ?? stored.exam_review_points ?? 0) || 0;
  const all = Object.values(answers).filter(a => a?.answered);
  const correct = all.filter(a => a.correct).length;
  const points = earned(answers);
  const now = new Date().toISOString();
  const { error } = await supabase.from('user_progress').upsert({
    user_id: userId, updated_at: now,
    progress_data: {
      ...stored, answers, lastSaved: now,
      stats: {
        totalAnswered: all.length, correctAnswers: correct, points, examReviewPoints: review, totalNurseIQPoints: points + review,
        accuracy: all.length ? Math.round((correct / all.length) * 100) : 0,
      },
    },
  }, { onConflict: 'user_id' });
  if (error) throw error;
  // The dashboard reads the totals from the profile, which the website updates the same way.
  const { data: profile } = await supabase.from('consolidated_user_profiles_table')
    .select('login_count,gamification_points').eq('user_id', userId).maybeSingle();
  if (profile) {
    const { error: failed } = await supabase.from('consolidated_user_profiles_table').update({
      nurseiq_points: points + review,
      total_points: (profile.login_count || 0) * 10 + (profile.gamification_points || 0) + points + review,
      updated_at: now,
    }).eq('user_id', userId);
    if (failed) throw failed;
  }
  return answers;
}

/**
 * One set of answers per account, kept in the database, so points are the same on every phone and on the website.
 * The database marks each answer and adds up the points.
 */
export function serverPracticeStore(userId: string): PracticeStore {
  let queue: Promise<unknown> = Promise.resolve();
  const write = async (fresh: Answers) => {
    const list = Object.entries(fresh).map(([id, a]) => ({ id, option: a.selectedOption ?? '' }));
    const { data, error } = await supabase.rpc('nurseiq_record_answers', { p_answers: list });
    if (!error) return data as Answers;
    if (error.code === 'PGRST202') return writeFromApp(userId, fresh);
    throw error;
  };
  return {
    load: async () => (await serverProgress(userId)).answers ?? {},
    save: fresh => {
      const next = queue.then(() => write(fresh));
      queue = next.catch(() => undefined);
      return next;
    },
  };
}

/** Earlier versions kept a NurseIQ learner's answers on the phone. They move to the account once. */
export async function movePhoneAnswers(userId: string, courseIds: string[]): Promise<void> {
  const store = serverPracticeStore(userId);
  for (const course of courseIds) {
    const key = `cn.practice.${userId}.${course}`;
    const saved: Answers = JSON.parse((await AsyncStorage.getItem(key)) || '{}');
    if (!Object.keys(saved).length) continue;
    const kept = await store.save(saved);
    // Removed only once every answer is safely on the account.
    if (Object.keys(saved).every(id => kept[id])) await AsyncStorage.removeItem(key);
  }
}
