import ReactMarkdown from 'react-markdown';
export function Markdown({ body }: { body: string }) {
    return <div className="markdown"><ReactMarkdown skipHtml components={{
        img: () => <span className="muted">[为保护隐私，不加载图片]</span>,
        a: ({ children }) => <span className="markdown-link" title="离线模式不打开外部链接">{children}</span>
    }}>{body || '暂无正文。'}</ReactMarkdown></div>;
}
