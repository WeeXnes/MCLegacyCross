import React, { useMemo } from 'react';
import { getDarkNewsTextureUrl } from '../textures';

interface NewsPanelProps {
  onOpenExternal: (url: string) => void;
}

export const NewsPanel: React.FC<NewsPanelProps> = ({ onOpenExternal }) => {
  const bgUrl = useMemo(() => getDarkNewsTextureUrl(), []);

  return (
    <div
      className="mc-news-outer"
      style={{
        backgroundImage: bgUrl ? `url(${bgUrl})` : undefined,
      }}
    >
      <div className="mc-news-inner">
        {/* Left Main Column: Minecraft News Feed */}
        <div className="mc-news-main-col">
          <h1 className="mc-news-title">Minecraft News</h1>

          <div className="mc-news-article">
            <div
              className="mc-news-heading-link"
              onClick={() => onOpenExternal('https://www.minecraft.net')}
            >
              Welcome to MCLegacy!
            </div>

            <p className="mc-news-text">
              Introducing MCLegacy, the old Minecraft launcher, but updated for Windows, Linux,
              and macOS. Current features include:
            </p>

            <ul className="mc-news-bullets">
              <li>Microsoft Authentication &amp; Offline Profiles</li>
              <li>Bundled isolated Java 8, 17 &amp; 21 runtime manager</li>
              <li>Full Vanilla, Fabric, Forge, NeoForge &amp; Quilt version support</li>
              <li>Built-in 3D Skin &amp; Cape Editor with Minecraft.net sync</li>
              <li>Authentic 2013–2016 visuals 1:1 recreation</li>
            </ul>

            <p className="mc-news-text" style={{ marginTop: 10 }}>
              Planned features include:
            </p>

            <ul className="mc-news-bullets">
              <li>Optifine cape management</li>
              <li>Support demo users</li>
            </ul>

            <div className="mc-news-text" style={{ marginTop: 10 }}>
              <div>We&apos;ll keep you posted.</div>
              <div>- WeeXnes</div>
              <div>
                P.S. Check out{' '}
                <span
                  className="mc-link"
                  onClick={() => onOpenExternal('https://help.minecraft.net')}
                >
                  the documentation
                </span>
                !
              </div>
            </div>
          </div>

          <div className="mc-news-article" style={{ marginTop: 22 }}>
            <div
              className="mc-news-heading-link"
              onClick={() => onOpenExternal('https://www.minecraft.net')}
            >
              Village &amp; Pillage out today on Java
            </div>
            <p className="mc-news-text">
              Explore updated villages, trade with wandering traders, and defend settlements from
              pillager raids across Minecraft Java Edition on Windows, Linux, and macOS.
            </p>
          </div>
        </div>

        {/* Right Sidebar Column: Official Links & Other Games */}
        <div className="mc-news-sidebar">
          <h2 className="mc-sidebar-heading">Official links:</h2>

          <div className="mc-sidebar-group">
            <span
              className="mc-link"
              onClick={() => onOpenExternal('https://www.minecraft.net')}
            >
              Minecraft.net
            </span>
            <span
              className="mc-link"
              onClick={() => onOpenExternal('https://www.minecraft.net/realms')}
            >
              Minecraft Realms
            </span>
            <span
              className="mc-link"
              onClick={() => onOpenExternal('https://facebook.com/minecraft')}
            >
              Minecraft on Facebook
            </span>
            <span
              className="mc-link"
              onClick={() => onOpenExternal('https://shop.minecraft.net')}
            >
              Merchandise
            </span>
          </div>

          <div className="mc-sidebar-group">
            <span
              className="mc-link"
              onClick={() => onOpenExternal('https://bugs.mojang.com')}
            >
              Bug tracker
            </span>
            <span
              className="mc-link"
              onClick={() => onOpenExternal('https://help.minecraft.net')}
            >
              Account Support
            </span>
          </div>

          <div className="mc-sidebar-group">
            <span
              className="mc-link"
              onClick={() => onOpenExternal('https://twitter.com/Mojang')}
            >
              Mojang on Twitter
            </span>
            <span
              className="mc-link"
              onClick={() => onOpenExternal('https://twitter.com/MojangSupport')}
            >
              Support on Twitter
            </span>
          </div>

          <div style={{ marginTop: 18 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 'bold',
                color: '#ffffff',
                marginBottom: 10,
              }}
            >
              Try Mojang&apos;s other games!
            </div>

            <div className="mc-badge-scrolls">SCROLLS</div>
            <div className="mc-badge-cobalt">COBALT</div>
            <div className="mc-badge-minecraft">MINECRAFT</div>
          </div>
        </div>
      </div>
    </div>
  );
};
