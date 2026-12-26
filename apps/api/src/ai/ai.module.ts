import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ContentModule } from '../content/content.module';
import { DatabasesModule } from '../databases/databases.module';
import { PagesModule } from '../pages/pages.module';
import { MarkdownController } from './markdown.controller';
import { McpController } from './mcp.controller';
import { McpService } from './mcp.service';
import { MemoryService } from './memory.service';
import { NamedDatabaseService } from './named-database.service';
import { PageMarkdownService } from './page-markdown.service';

/** Jotion für KI-Programme und Skripte: Seiten als Markdown, Gedächtnis, MCP-Server. */
@Module({
  imports: [AuthModule, ContentModule, DatabasesModule, PagesModule],
  controllers: [MarkdownController, McpController],
  providers: [PageMarkdownService, MemoryService, NamedDatabaseService, McpService],
  exports: [PageMarkdownService, McpService],
})
export class AiModule {}
