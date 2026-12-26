import { DashboardModule } from './dashboard/dashboard.module';
import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AuthModule } from './auth/auth.module';
import { CollabModule } from './collab/collab.module';
import { CommonModule } from './common/common.module';
import { ContentModule } from './content/content.module';
import { DatabasesModule } from './databases/databases.module';
import { ConfigModule } from './config/config.module';
import { EventsModule } from './events/events.module';
import { FilesModule } from './files/files.module';
import { HealthModule } from './health/health.module';
import { InfraModule } from './infra/infra.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { TemplatesModule } from './templates/templates.module';
import { AutomationsModule } from './automations/automations.module';
import { loggerOptions } from './logger';
import { PlannerModule } from './planner/planner.module';
import { PagesModule } from './pages/pages.module';
import { ShelfModule } from './shelf/shelf.module';
import { SharingModule } from './sharing/sharing.module';
import { CommentsModule } from './comments/comments.module';
import { HistoryModule } from './history/history.module';
import { ApiTokensModule } from './tokens/api-tokens.module';
import { TransferModule } from './transfer/transfer.module';
import { FeedbackModule } from './feedback/feedback.module';
import { PushModule } from './push/push.module';
import { GradesModule } from './grades/grades.module';
import { MoneyModule } from './money/money.module';
import { HabitsModule } from './habits/habits.module';
import { ContactsModule } from './contacts/contacts.module';
import { LibraryModule } from './library/library.module';
import { FamilyModule } from './family/family.module';
import { RecipesModule } from './recipes/recipes.module';
import { TrainingModule } from './training/training.module';
import { InsightsModule } from './insights/insights.module';
import { StockModule } from './stock/stock.module';
import { AiModule } from './ai/ai.module';
import { AssistantModule } from './assistant/assistant.module';
import { OAuthModule } from './oauth/oauth.module';
import { AdminModule } from './admin/admin.module';
import { BoardsModule } from './boards/boards.module';
import { CardsModule } from './cards/cards.module';
import { SmartHomeModule } from './smart-home/smart-home.module';
import { StudyModule } from './study/study.module';
import { PermissionsModule } from './permissions/permissions.module';
import { VaultModule } from './vault/vault.module';
import { WorkspacesModule } from './workspaces/workspaces.module';

@Module({
  imports: [
    LoggerModule.forRoot(loggerOptions()),
    ConfigModule,
    InfraModule,
    CommonModule,
    PermissionsModule,
    EventsModule,
    AuthModule,
    CollabModule,
    WorkspacesModule,
    PagesModule,
    DatabasesModule,
    FilesModule,
    ContentModule,
    HealthModule,
    DashboardModule,
    PlannerModule,
    IntegrationsModule,
    TemplatesModule,
    AutomationsModule,
    SharingModule,
    CommentsModule,
    HistoryModule,
    ApiTokensModule,
    TransferModule,
    AdminModule,
    FeedbackModule,
    PushModule,
    StockModule,
    AiModule,
    AssistantModule,
    OAuthModule,
    VaultModule,
    HabitsModule,
    ShelfModule,
    LibraryModule,
    RecipesModule,
    FamilyModule,
    TrainingModule,
    ContactsModule,
    BoardsModule,
    GradesModule,
    MoneyModule,
    InsightsModule,
    CardsModule,
    StudyModule,
    SmartHomeModule,
  ],
})
export class AppModule {}
