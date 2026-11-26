import type { ReactNode } from "react";

type Props = { title: string; description?: string; photo: string; children?: ReactNode };

export default function PhotoHeading({ title, description, photo, children }: Props) {
  return <header className="in-editorial">
    <div className="in-editorial-image" aria-hidden="true"><img src={'/fotografia/' + photo + '.webp'} alt=""/></div>
    <div className="in-frame in-editorial-inner">
      <div><h1>{title}</h1>{description && <p>{description}</p>}{children}</div>
    </div>
  </header>;
}
