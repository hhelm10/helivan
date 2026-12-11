// next.config.mjs

import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math';
import createMDX from "@next/mdx";
import rehypeKatex from "rehype-katex";


/** @type {import('next').NextConfig} */
const nextConfig = {
    pageExtensions: ['ts', 'tsx', 'js', 'jsx', 'md', 'mdx'],
    reactStrictMode: true,
    async redirects() {
        return [
            {
                source: '/about',
                destination: '/',
                permanent: true,
            },
            {
                source: '/apps',
                destination: '/#interactables',
                permanent: true,
            },
            {
                source: '/interactables',
                destination: '/#interactables',
                permanent: false,
            },
            {
                source: '/p/demas',
                destination: '/p/decs',
                permanent: true,
            },
            {
                source: '/projects/demas',
                destination: '/p/decs',
                permanent: true,
            },
            // The Fed Stance Index lives on its own domain
            {
                source: '/p/pbi',
                destination: 'https://www.federalreserve.ai/',
                permanent: false,
            },
            // Projects moved from /projects/* to /p/*
            {
                source: '/projects/:path*',
                destination: '/p/:path*',
                permanent: true,
            },
        ];
    },
    // Standalone HTML pages live in public/p/<name>/index.html
    // and are served at /p/<name>
    async rewrites() {
        return [
            // Quench runs on Railway with basePath /p/quench; proxy it here.
            {
                source: '/p/quench',
                destination: 'https://quench.helivan.io/p/quench',
            },
            {
                source: '/p/quench/:path*',
                destination: 'https://quench.helivan.io/p/quench/:path*',
            },
            {
                source: '/p/:name',
                destination: '/p/:name/index.html',
            },
        ];
    },
    typescript: {
        ignoreBuildErrors: true,
    },
    experimental: {
        mdxRs: false,
    }
}

const withMDX = createMDX({
    options: {
        remarkPlugins: [remarkMath],
        rehypePlugins: [rehypeKatex],
    }
});

// Merge MDX config with Next.js config
export default withMDX(nextConfig)

