-- Student blog: authors can see their own posts, admins can review them,
-- and approved posts can be read on the public website.

begin;

-- Without this the portal's "submit and return the new row" fails, and a
-- student cannot see whether their post is waiting or was declined.
create policy "Students can view own blog posts" on public.student_blog_posts
  for select to authenticated using (author_id = auth.uid());

-- Approved posts for the public website. Only publishable fields are returned.
create or replace function public.public_blog_posts(p_slug text default null, p_limit int default 12)
returns table (slug text, title text, category text, excerpt text, content text,
               featured_image text, author_name text, institution_name text, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.slug, b.title, b.category,
         left(regexp_replace(b.content, '\s+', ' ', 'g'), 220),
         case when p_slug is null then null else b.content end,
         case when b.featured_image ~* '^https://' then b.featured_image end,
         coalesce(p.full_name::text, b.author_name, 'Student'),
         i.name::text,
         b.published_at
    from public.student_blog_posts b
    left join public.consolidated_user_profiles_table p on p.user_id = b.author_id
    left join public.institutions i on i.id = b.institution_id
   where b.status = 'approved' and (p_slug is null or b.slug = p_slug)
   order by b.is_featured desc, b.published_at desc nulls last
   limit least(greatest(coalesce(p_limit, 12), 1), 50)
$$;

-- The review queue: the platform super admin sees every post,
-- an institution admin sees their own institution's posts.
create or replace function public.blog_posts_for_review()
returns table (id uuid, title text, category text, content text, featured_image text,
               status text, rejection_reason text, author_name text, institution_name text,
               created_at timestamptz, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.id, b.title, b.category, b.content, b.featured_image, b.status, b.rejection_reason,
         coalesce(p.full_name::text, b.author_name, 'Student'), i.name::text,
         b.created_at, b.published_at
    from public.student_blog_posts b
    left join public.consolidated_user_profiles_table p on p.user_id = b.author_id
    left join public.institutions i on i.id = b.institution_id
   where private.is_current_auth_session_valid()
     and (private.is_primary_superadmin() or private.is_active_institution_admin(b.institution_id))
   order by (b.status = 'pending') desc, b.created_at desc
   limit 200
$$;

-- Publish, or decline / take down with a reason the student can read.
create or replace function public.review_blog_post(p_id uuid, p_decision text, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  post_institution uuid;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Unknown decision';
  end if;
  select b.institution_id into post_institution from public.student_blog_posts b where b.id = p_id;
  if not found then
    raise exception 'Post not found';
  end if;
  if not (private.is_current_auth_session_valid()
          and (private.is_primary_superadmin() or private.is_active_institution_admin(post_institution))) then
    raise exception 'You are not allowed to review this post' using errcode = '42501';
  end if;
  update public.student_blog_posts
     set status = p_decision,
         rejection_reason = case when p_decision = 'rejected' then nullif(trim(p_reason), '') end
   where id = p_id;
end $$;

revoke all on function public.public_blog_posts(text, int) from public;
revoke all on function public.blog_posts_for_review() from public, anon;
revoke all on function public.review_blog_post(uuid, text, text) from public, anon;
grant execute on function public.public_blog_posts(text, int) to anon, authenticated;
grant execute on function public.blog_posts_for_review() to authenticated;
grant execute on function public.review_blog_post(uuid, text, text) to authenticated;

commit;
