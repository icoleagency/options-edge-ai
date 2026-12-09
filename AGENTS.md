<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep Bull vs Bear scoring in a pure, timestamp-gated module separate from the existing recommendation engine, so comparison rules cannot change existing trade setups.
- Reuse the existing ticker-scoped query caches for comparison data; options comparison accepts only timestamped provider contracts and remains unavailable without a real source.
