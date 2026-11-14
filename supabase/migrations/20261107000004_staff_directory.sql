-- Any active staff member can see the staff directory (names and roles) for assignment and display.
create policy staff_directory_read on public.staff for select using (public.is_staff());
